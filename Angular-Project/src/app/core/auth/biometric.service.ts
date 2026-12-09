import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthFailure, AuthService } from './auth.service';
import type { AppUser } from './auth.models';
import { FACE_SIGN_IN_ENABLED, biometricStore } from './biometric-store';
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

/** The switch and its limits live in biometric-store.ts (AuthService needs it too, without importing this file). */
export { FACE_SIGN_IN_ENABLED };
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
 * - 'face' (shown as "Face ID"): the camera in this browser (FaceService). No device PIN. Always unlocks the session saved
 *   here. No liveness check (see FACE_SIGN_IN_ENABLED). The face numbers are also saved to a JSON file on this computer.
 * - 'fingerprint': a WebAuthn passkey, so the DEVICE does the check (Touch ID, Windows Hello, Android) and may offer
 *   its PIN instead; the page cannot choose. With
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
    return !!me && (!!biometricStore.get(me.firebaseUid) || (FACE_SIGN_IN_ENABLED && !!biometricStore.getFace(me.firebaseUid)));
  });

  /** What this device can do: a camera for Face ID, a built-in authenticator (passkey) for Fingerprint. */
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
    // the caller (settings) then calls autoSaveFaceFile() so the face also goes to the file on this computer
  }

  /**
   * Keeps the local face file up to date automatically. Chrome and Edge: you choose the file ONCE, later saves
   * overwrite it silently (the browser may ask permission again after a restart). Other browsers cannot write a file
   * without a click, so a new copy is downloaded instead. Cancelling the file dialog means "do not save".
   * Removing the face does not delete the file: delete it yourself.
   */
  /** Resolves true when the file was written or downloaded, false when the person cancelled the file dialog. */
  async autoSaveFaceFile(): Promise<boolean> {
    const uid = this.requireUser().firebaseUid;
    const text = biometricStore.exportFace(uid);
    if (!text) return false;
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
        return true;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return false; // the person cancelled
        // any other problem: fall back to a plain download below
      }
    }
    this.downloadFaceFile();
    return true;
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

  /**
   * Loads a face file saved earlier, so the face is not lost when this browser's storage is cleared or on another browser.
   * It only works for the same account that created it, and like setting up a face it needs a recently confirmed password.
   */
  async loadFaceFile(file: File): Promise<void> {
    if (!FACE_SIGN_IN_ENABLED) throw new BiometricError('unsupported', FACE_DISABLED_REASON);
    this.requireChangeAllowed();
    if (file.size > 200_000) throw new BiometricError('not-enrolled', 'This is not a valid face file.');
    try {
      biometricStore.importFace(this.requireUser().firebaseUid, await file.text());
    } catch (err) {
      throw new BiometricError('not-enrolled', err instanceof Error ? err.message : 'This is not a valid face file.');
    }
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
    if (!saved) throw new BiometricError('not-enrolled', 'Fingerprint is not set up on this device. Sign in with your email first.');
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
