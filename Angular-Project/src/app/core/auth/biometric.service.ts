import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthFailure, AuthService } from './auth.service';
import type { AppUser } from './auth.models';
import { biometricStore } from './biometric-store';
import type { BiometricMethod, FaceEnrollment } from './biometric-store';
import { FaceService } from './face.service';
import { BiometricError, WebAuthnService } from './webauthn.service';

/**
 * The one entry point for face and fingerprint sign in.
 * - Face: the camera in this browser (FaceService). No device PIN. Always unlocks the session saved here.
 * - Fingerprint: WebAuthn, so the DEVICE does the check and may offer its PIN. With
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
    return !!me && (!!biometricStore.get(me.firebaseUid) || !!biometricStore.getFace(me.firebaseUid));
  });

  /** What this device can do: a camera for Face, a platform authenticator for Fingerprint. */
  async support(): Promise<Record<BiometricMethod, boolean>> {
    return { face: this.face.isCameraSupported(), fingerprint: await this.webauthn.isSupported() };
  }

  async enrollFingerprint(): Promise<void> {
    const me = this.requireUser();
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
    biometricStore.setFace(this.requireUser().firebaseUid, { descriptors, createdAt: new Date().toISOString() });
    this.changed();
  }

  async remove(method: BiometricMethod): Promise<void> {
    const me = this.requireUser();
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
    if (method === 'fingerprint' && this.mode === 'provider') return true;
    const lock = this.auth.lockedAccount();
    if (!lock) return false;
    return !!(method === 'face' ? biometricStore.getFace(lock.firebaseUid) : biometricStore.get(lock.firebaseUid));
  }

  /** Faces the camera may match at login: only the account whose session is waiting here. */
  faceCandidates(): { userId: string; enrollment: FaceEnrollment }[] {
    const lock = this.auth.lockedAccount();
    const enrollment = lock ? biometricStore.getFace(lock.firebaseUid) : null;
    return lock && enrollment ? [{ userId: lock.firebaseUid, enrollment }] : [];
  }

  /** After the camera panel recognized someone. */
  signInWithFace(matchedUid: string): Promise<AppUser> {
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
