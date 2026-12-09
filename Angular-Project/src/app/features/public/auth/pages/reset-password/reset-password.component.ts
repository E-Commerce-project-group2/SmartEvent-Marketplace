import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { emailValidator } from '../../../../../shared/validators';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

const RESEND_SECONDS = 30;

/** Standalone Reset Password page (page 61): sends the Firebase reset email. */
@Component({
  selector: 'app-reset-password',
  standalone: false,
  templateUrl: './reset-password.component.html',
  styleUrls: ['../../auth-shell.css', './reset-password.component.css'],
})
export class ResetPasswordComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
  });
  readonly loading = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');
  /** Seconds before another reset email may be requested. */
  readonly wait = signal(0);

  get email() {
    return this.form.controls.email;
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private startCooldown(): void {
    this.wait.set(RESEND_SECONDS);
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.wait.update((n) => Math.max(0, n - 1));
      if (this.wait() === 0 && this.timer) clearInterval(this.timer);
    }, 1000);
  }

  /** Another address: back to the form (the cool-down still applies to a new request). */
  change(): void {
    this.sent.set(false);
  }

  async submit(): Promise<void> {
    if (this.loading() || this.wait() > 0) return; // no repeated submissions
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.sendPasswordReset(this.email.value.trim());
      this.sent.set(true);
      this.startCooldown();
    } catch (err) {
      // do not reveal whether an account exists
      if (err instanceof AuthFailure && err.code === 'auth/user-not-found') {
        this.sent.set(true);
        this.startCooldown();
      } else this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
