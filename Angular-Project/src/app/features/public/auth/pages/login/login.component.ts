import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { emailValidator } from '../../../../../shared/validators';
import { roleHome } from '../../../../../core/auth/auth.models';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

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

  async forgotPassword(): Promise<void> {
    this.error.set('');
    this.info.set('');
    this.email.markAsTouched();
    if (this.email.invalid) return;
    try {
      await this.auth.sendPasswordReset(this.email.value);
    } catch (err) {
      // never reveal whether the address has an account: only real failures are shown
      if (!(err instanceof AuthFailure) || err.code !== 'auth/user-not-found') {
        this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
        return;
      }
    }
    this.info.set('If an account exists for this email, a password reset link has been sent.');
  }

  /** Only allow in-app paths (blocks open redirects like //evil.com). */
  private safeReturnUrl(): string | null {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
  }
}
