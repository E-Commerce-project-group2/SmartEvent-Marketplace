import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { emailValidator } from '../../../../../shared/validators';
import { roleHome } from '../../../../../core/auth/auth.models';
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
  readonly bioError = signal('');

  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly loading = signal(false);
  readonly error = signal('');
  readonly info = signal('');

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

  async useFingerprint(): Promise<void> {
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
