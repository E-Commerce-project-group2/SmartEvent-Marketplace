import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthFailure, AuthService } from './auth.service';
import type { AppUser } from './auth.models';
import { biometricStore } from './biometric-store';
import type { BiometricMethod, FaceEnrollment } from './biometric-store';
import { FaceService } from './face.service';
import { BiometricError, WebAuthnService } from './webauthn.service';
import type { DeviceKind } from './webauthn.service';

interface FileHandle {
  queryPermission(o: object): Promise<string>;
  requestPermission(o: object): Promise<string>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

/**
 * How the device's own face and fingerprint check is named on screen (i18n keys), by device family.
 * Face ID, Windows Hello face, Touch ID and Android face or fingerprint unlock all come through the same WebAuthn passkey.
 */
export const DEVICE_HINT_KEYS: Record<DeviceKind, string> = {
  apple: 'bio.device.apple',
  windows: 'bio.device.windows',
  android: 'bio.device.android',
  other: 'bio.device.other',
};

/**
 * The BROWSER CAMERA face matcher is OFF (face through the device's own authenticator, such as Face ID or Windows Hello,
 * is on: it is the device passkey, see 'fingerprint' below). Matching a face in the browser (@vladmandic/face-api) has no liveness check (a photo or video
 * passes), keeps numeric templates in localStorage, and nothing but this page verifies the result, so it cannot be
 * trusted to open an account or to establish a Firebase session. Turn it on only after a trusted verification service
 * with liveness detection exists (docs/BIOMETRICS-DECISION.md). Nothing new is stored while it is off; face data an
 * earlier version saved can still be seen and removed in My Profile.
 */
export const FACE_SIGN_IN_ENABLED: boolean = false; // the browser camera matcher only
export const FACE_DISABLED_REASON =
  'Face sign-in is switched off: a face matched in the browser has no liveness check and cannot be trusted to open an account.';

/** Remembers the chosen file per account (a file handle holds no face data, only the place of the file). */
const handleStore = {
  open: () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('se-face-file', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('h');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }),
  async get(uid: string): Promise<FileHandle | null> {
    const db = await this.open();
    return new Promise((resolve) => {
      const r = db.transaction('h').objectStore('h').get(uid);
      r.onsuccess = () => resolve((r.result as FileHandle) ?? null);
      r.onerror = () => resolve(null);
    });
  },
  async set(uid: string, handle: FileHandle): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve) => {
      const t = db.transaction('h', 'readwrite');
      t.objectStore('h').put(handle, uid);
      t.oncomplete = () => resolve();
      t.onerror = () => resolve();
    });
  },
};

/**
 * The one entry point for face and fingerprint sign in.
 * - 'face': the old camera matcher in this browser (FaceService). Switched off; old data can only be removed.
 * - 'fingerprint' (shown as "Face ID or fingerprint"): a WebAuthn passkey, so the DEVICE checks the face or the finger
 *   (Face ID, Touch ID, Windows Hello face or fingerprint, Android) and may offer its PIN instead. The page cannot choose
 *   between face and finger, and one passkey per account and device covers both. With
 *   environment.passkeyProviderId set ('provider' mode) it signs in from scratch through that provider;
 *   otherwise ('device' mode) it unlocks the saved session.
 * Unlocking a saved session is a convenience lock, not server-side security.
 */
@Injectable({ providedIn: 'root' })
export class BiometricService {
  private readonly auth = inject(AuthService);
  private readonly webauthn = inject(WebAuthnService);
  private readonly face = inject(FaceService);
  private readonly providerId = environment.passkeyProviderId;
  /** Bumped after every change to the device records, so computed values re-read them. */
  private readonly version = signal(0);

  readonly mode: 'provider' | 'device' = this.providerId ? 'provider' : 'device';
  /** The device family, only to name its face and fingerprint check on screen (Face ID, Windows Hello). */
  readonly deviceKind: DeviceKind = this.webauthn.deviceKind();
  /** i18n key of that name. */
  readonly deviceHintKey = DEVICE_HINT_KEYS[this.deviceKind];

  /** Methods turned on for the signed-in account. */
  readonly enrolled = computed<BiometricMethod[]>(() => {
    this.version();
    const me = this.auth.user();
    if (!me) return [];
    const finger =
      this.mode === 'provider' ? this.auth.linkedProviders().includes(this.providerId) : !!biometricStore.get(me.firebaseUid);
    const methods: BiometricMethod[] = [];
    if (biometricStore.getFace(me.firebaseUid)) methods.push('face');
    if (finger) methods.push('fingerprint');
    return methods;
  });

  /** True when Logout would only lock the session on this device. */
  readonly canLock = computed(() => {
    this.version();
    const me = this.auth.user();
    return !!me && !!biometricStore.get(me.firebaseUid); // only a device passkey can unlock a saved session
  });

  /** What this device can do: 'fingerprint' = a built-in face or fingerprint authenticator; 'face' = the camera matcher (off). */
  async support(): Promise<Record<BiometricMethod, boolean>> {
    return { face: FACE_SIGN_IN_ENABLED && this.face.isCameraSupported(), fingerprint: await this.webauthn.isSupported() };
  }

  async enrollFingerprint(): Promise<void> {
    const me = this.requireUser();
    this.requireChangeAllowed();
    if (this.mode === 'provider') {
      // no await before this call: browsers only allow the popup straight from the click
      await this.auth.linkProvider(this.providerId);
    } else {
      biometricStore.set(me.firebaseUid, await this.webauthn.create(me.firebaseUid, me.email, me.name));
    }
    this.changed();
  }

  /** Called with the samples the camera panel collected. */
  saveFace(descriptors: number[][]): void {
    if (!FACE_SIGN_IN_ENABLED) throw new BiometricError('unsupported', FACE_DISABLED_REASON); // no new face templates are stored
    this.requireChangeAllowed();
    biometricStore.setFace(this.requireUser().firebaseUid, { descriptors, createdAt: new Date().toISOString() });
    this.changed();
    void this.autoSaveFaceFile(); // the local file follows every save, without another click
  }

  /**
   * Keeps the local face file up to date automatically. Chrome and Edge: you choose the file ONCE, later saves
   * overwrite it silently (the browser may ask permission again after a restart). Other browsers cannot write a file
   * without a click, so a new copy is downloaded instead. Cancelling the file dialog means "do not save".
   * Removing the face does not delete the file: delete it yourself.
   */
  async autoSaveFaceFile(): Promise<void> {
    const uid = this.requireUser().firebaseUid;
    const text = biometricStore.exportFace(uid);
    if (!text) return;
    const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<FileHandle> }).showSaveFilePicker;
    if (picker) {
      try {
        let handle = await handleStore.get(uid);
        if (handle && (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') handle = null;
        if (!handle) {
          handle = await picker.call(window, { suggestedName: 'smartevent-face-local.face.json', types: [{ description: 'Face file', accept: { 'application/json': ['.json'] } }] });
          await handleStore.set(uid, handle);
        }
        const out = await handle.createWritable();
        await out.write(text);
        await out.close();
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return; // the person cancelled
        // any other problem: fall back to a plain download below
      }
    }
    this.downloadFaceFile();
  }

  /**
   * Saves the face of the signed-in account to a file on THIS computer (the browser's Downloads folder), never to
   * MockAPI or the project. The file holds personal numbers: do not commit, upload or share it.
   */
  downloadFaceFile(): void {
    const text = biometricStore.exportFace(this.requireUser().firebaseUid);
    if (!text) throw new BiometricError('not-enrolled', 'No face is saved for this account yet.');
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'smartevent-face-local.face.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Loads a face file saved earlier. It only works for the same account that created it. */
  async loadFaceFile(file: File): Promise<void> {
    if (file.size > 200_000) throw new BiometricError('not-enrolled', 'This is not a valid face file.');
    biometricStore.importFace(this.requireUser().firebaseUid, await file.text());
    this.changed();
  }

  async remove(method: BiometricMethod): Promise<void> {
    const me = this.requireUser();
    if (method !== 'face') this.requireChangeAllowed(); // removing legacy face data needs no password: it only deletes data
    if (method === 'face') biometricStore.setFace(me.firebaseUid, null);
    else if (this.mode === 'provider') await this.auth.unlinkProvider(this.providerId);
    else biometricStore.set(me.firebaseUid, null);
    this.version.update((v) => v + 1);
  }

  /** Secure fallback for a device that cannot do biometrics: the account keeps using email and password. */
  skipEnrollment(): void {
    biometricStore.finishEnrollment();
  }

  /** Can the login page use this method right now? */
  canSignIn(method: BiometricMethod): boolean {
    if (method === 'face' && !FACE_SIGN_IN_ENABLED) return false;
    if (method === 'fingerprint' && this.mode === 'provider') return true;
    const lock = this.auth.lockedAccount();
    if (!lock) return false;
    return !!(method === 'face' ? biometricStore.getFace(lock.firebaseUid) : biometricStore.get(lock.firebaseUid));
  }

  /** Faces the camera may match at login: only the account whose session is waiting here. */
  faceCandidates(): { userId: string; enrollment: FaceEnrollment }[] {
    if (!FACE_SIGN_IN_ENABLED) return [];
    const lock = this.auth.lockedAccount();
    const enrollment = lock ? biometricStore.getFace(lock.firebaseUid) : null;
    return lock && enrollment ? [{ userId: lock.firebaseUid, enrollment }] : [];
  }

  /** After the camera panel recognized someone. */
  signInWithFace(matchedUid: string): Promise<AppUser> {
    if (!FACE_SIGN_IN_ENABLED) return Promise.reject(new BiometricError('unsupported', FACE_DISABLED_REASON));
    if (this.auth.lockedAccount()?.firebaseUid !== matchedUid) {
      return Promise.reject(new BiometricError('not-enrolled', 'This face has no saved session here. Sign in with your email first.'));
    }
    return this.auth.unlock();
  }

  async signInWithFingerprint(): Promise<AppUser> {
    if (this.mode === 'provider') return this.auth.signInWithProvider(this.providerId);
    const lock = this.auth.lockedAccount();
    const saved = lock ? biometricStore.get(lock.firebaseUid) : null;
    if (!saved) throw new BiometricError('not-enrolled', 'Face ID or fingerprint is not set up on this device. Sign in with your email first.');
    await this.webauthn.verify(saved);
    return this.auth.unlock();
  }

  /** When this method was turned on for the signed-in account (null if it is not). Shown in settings. */
  enrolledSince(method: BiometricMethod): string | null {
    this.version();
    const me = this.auth.user();
    if (!me) return null;
    if (method === 'face') return biometricStore.getFace(me.firebaseUid)?.createdAt ?? null;
    return this.mode === 'provider' ? null : biometricStore.get(me.firebaseUid)?.createdAt ?? null;
  }

  /**
   * Changing a credential (turn on, remove) needs an active account and a password typed in the last 5 minutes, so a
   * session left open on a shared computer cannot add its own unlock method. The settings screen asks for the password.
   */
  private requireChangeAllowed(): void {
    if (this.auth.effectiveStatus() !== 'active') throw new BiometricError('not-enrolled', 'Device unlock is only available for an active account.');
    if (!this.auth.recentlyConfirmed()) throw new AuthFailure('auth/requires-recent-login', 'Please confirm your password to continue.');
  }

  private changed(): void {
    biometricStore.finishEnrollment();
    this.version.update((v) => v + 1);
  }

  private requireUser(): AppUser {
    const me = this.auth.user();
    if (!me) throw new AuthFailure('auth/requires-recent-login', 'Please sign in again to continue.');
    return me;
  }
}
