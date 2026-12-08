import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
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
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly loading = signal(false);
  readonly error = signal('');

  get email() {
    return this.form.controls.email;
  }
  get password() {
    return this.form.controls.password;
  }

  async submit(): Promise<void> {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      const profile = await this.auth.signIn(email.trim(), password);
      // returnUrl wins (guard sent the user here); otherwise go to the role's home
      await this.router.navigateByUrl(this.safeReturnUrl() ?? roleHome(profile.role));
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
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
