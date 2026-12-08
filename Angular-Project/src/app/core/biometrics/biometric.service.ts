import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { AppUser } from '../auth/auth.models';
import { biometricStore } from './biometric-store';
import type { FaceEnrollment } from './biometric-store';
import { FaceService } from './face.service';
import { BiometricError, WebAuthnService } from './webauthn.service';

export interface EnrolledMethods {
  fingerprint: boolean;
  face: boolean;
}

/**
 * One entry point for biometric quick sign-in (BIO-02 fingerprint, BIO-03 Face ID, BIO-04 settings).
 * The flow is "lock and unlock": a signed-in user enrols a method, then can lock the app; the login page
 * unlocks it with that method. Signing out for real (or an expired session) always requires the password.
 */
@Injectable({ providedIn: 'root' })
export class BiometricService {
  private readonly auth = inject(AuthService);
  private readonly webauthn = inject(WebAuthnService);
  private readonly face = inject(FaceService);

  isFingerprintSupported(): Promise<boolean> {
    return this.webauthn.isSupported();
  }

  isFaceSupported(): boolean {
    return this.face.isCameraSupported();
  }

  methods(userId: string): EnrolledMethods {
    const e = biometricStore.get(userId);
    return { fingerprint: !!e.passkey, face: !!e.face };
  }

  hasAny(userId: string): boolean {
    const m = this.methods(userId);
    return m.fingerprint || m.face;
  }

  faceEnrollment(userId: string): FaceEnrollment | null {
    return biometricStore.get(userId).face ?? null;
  }

  async enrollFingerprint(user: AppUser): Promise<void> {
    await this.webauthn.enroll(user.id, user.email, user.name);
  }

  saveFace(userId: string, descriptors: number[][]): void {
    this.face.save(userId, descriptors);
  }

  removeFingerprint(userId: string): void {
    this.webauthn.remove(userId);
  }

  removeFace(userId: string): void {
    this.face.remove(userId);
  }

  /** Removes everything for this user on this device (used when the user turns biometrics off). */
  removeAll(userId: string): void {
    biometricStore.set(userId, {});
  }

  /** Login page, fingerprint button. */
  async unlockWithFingerprint(): Promise<AppUser> {
    const lock = this.auth.lockedAccount();
    if (!lock) throw new BiometricError('not-enrolled', 'Nothing is locked on this device. Sign in with your password.');
    await this.webauthn.verify(lock.userId);
    return this.auth.unlock();
  }

  faceCandidates(): { userId: string; enrollment: FaceEnrollment }[] {
    return biometricStore.faceCandidates();
  }

  /** Login page, after the camera panel recognized someone. Only the person whose session is waiting here can be unlocked. */
  unlockAfterFaceMatch(userId: string): Promise<AppUser> {
    const lock = this.auth.lockedAccount();
    if (!lock || lock.userId !== userId) {
      throw new BiometricError('not-enrolled', 'Face recognized, but this account is not signed in on this device any more. Sign in with your password once, then Face ID works again.');
    }
    return this.auth.unlock();
  }
}
