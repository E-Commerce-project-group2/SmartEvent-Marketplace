import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { emailValidator } from '../../../../../shared/validators';
import { roleHome } from '../../../../../core/auth/auth.models';
import { FaceService } from '../../../../../core/biometrics/face.service';
import { BiometricService } from '../../../../../core/biometrics/biometric.service';
import { BiometricError } from '../../../../../core/biometrics/webauthn.service';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrls: ['../../auth-shell.css', './login.component.css'],
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly bio = inject(BiometricService);
  private readonly face = inject(FaceService);

  /** Account locked on this device (shown with fingerprint / Face ID buttons). */
  readonly locked = this.auth.lockedAccount;
  readonly methods = computed(() => {
    const l = this.locked();
    return l ? this.bio.methods(l.userId) : { fingerprint: false, face: false };
  });
  readonly enrollment = computed(() => {
    const l = this.locked();
    return l ? this.bio.faceEnrollment(l.userId) : null;
  });
  readonly faceOpen = signal(false);
  readonly fingerprintSupported = signal(false);
  readonly faceSupported = this.bio.isFaceSupported();
  /** Show the biometric block when this device can do it, or when a session is waiting to be unlocked. */
  readonly showBio = computed(() => this.fingerprintSupported() || this.faceSupported || !!this.locked());
  readonly bioError = signal('');

  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly loading = signal(false);
  readonly error = signal('');
  readonly info = signal(this.route.snapshot.queryParamMap.get('registered') ? 'Account created. Use the fingerprint or Face ID button above to sign in.' : '');

  get email() {
    return this.form.controls.email;
  }
  get password() {
    return this.form.controls.password;
  }

  async submit(): Promise<void> {
    this.error.set('');
    this.info.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      const profile = await this.auth.signIn(email.trim(), password);
      // pending companies and providers wait for approval; otherwise returnUrl wins (a guard sent the user here), then the role's home
      const target = profile.status === 'pending' ? '/auth/pending' : (this.safeReturnUrl() ?? roleHome(profile.role));
      await this.router.navigateByUrl(target);
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  constructor() {
    // warm up Face ID while the user types, so the scan starts instantly
    if (this.faceSupported && this.locked() && this.methods().face) this.face.preload();
    void this.bio.isFingerprintSupported().then((ok) => this.fingerprintSupported.set(ok));
  }

  /** Why a biometric button cannot sign in right now, or null when it can. */
  private blocker(method: 'fingerprint' | 'face'): string | null {
    const name = method === 'face' ? 'Face ID' : 'Fingerprint';
    if (!this.locked()) {
      return name + ' signs you back in after you lock the app. Sign in with your password once, turn on ' + name + ' in My Profile, then choose "Log out, keep fingerprint / Face ID" in the account menu.';
    }
    return this.methods()[method] ? null : name + ' is not turned on for this account on this device. Use your password, then turn it on in My Profile.';
  }

  openFace(): void {
    this.bioError.set(this.blocker('face') ?? '');
    if (!this.bioError()) this.faceOpen.set(true);
  }

  async useFingerprint(): Promise<void> {
    const why = this.blocker('fingerprint');
    if (why) {
      this.bioError.set(why);
      return;
    }
    await this.biometric(() => this.bio.unlockWithFingerprint());
  }

  async onFaceMatched(): Promise<void> {
    this.faceOpen.set(false);
    await this.biometric(() => this.bio.unlockAfterFaceMatch());
  }

  private async biometric(unlock: () => Promise<import('../../../../../core/auth/auth.models').AppUser>): Promise<void> {
    this.bioError.set('');
    this.loading.set(true);
    try {
      const profile = await unlock();
      const target = profile.status === 'pending' ? '/auth/pending' : (this.safeReturnUrl() ?? roleHome(profile.role));
      await this.router.navigateByUrl(target);
    } catch (err) {
      this.bioError.set(
        err instanceof BiometricError || err instanceof AuthFailure ? err.message : 'Biometric sign in failed. Use your password.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  /** Only allow in-app paths (blocks open redirects like //evil.com). */
  private safeReturnUrl(): string | null {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
  }
}
