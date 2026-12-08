import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { emailValidator } from '../../../../../shared/validators';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

/** Standalone Reset Password page (page 61): sends the Firebase reset email. */
@Component({
  selector: 'app-reset-password',
  standalone: false,
  templateUrl: './reset-password.component.html',
  styleUrls: ['../../auth-shell.css', './reset-password.component.css'],
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);

  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
  });
  readonly loading = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');

  get email() {
    return this.form.controls.email;
  }

  async submit(): Promise<void> {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.sendPasswordReset(this.email.value.trim());
      this.sent.set(true);
    } catch (err) {
      // do not reveal whether an account exists
      if (err instanceof AuthFailure && err.code === 'auth/user-not-found') this.sent.set(true);
      else this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
