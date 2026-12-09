import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { landingUrl } from '../../../../../core/auth/auth.models';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

const RESEND_SECONDS = 45;

/**
 * "Check your inbox" page. Customers and business accounts both land here after registering: protected pages stay
 * closed until Firebase says the email address is verified. Verification is separate from admin approval.
 */
@Component({
  selector: 'app-verify-email',
  standalone: false,
  templateUrl: './verify-email.component.html',
  styleUrls: ['../../auth-shell.css', './verify-email.component.css'],
})
export class VerifyEmailComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly user = this.auth.user;
  readonly checking = signal(false);
  readonly sending = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  readonly wait = signal(0);

  ngOnInit(): void {
    // the page is only for signed-in, unverified accounts: anyone else is sent on
    if (!this.auth.isLoggedIn()) void this.router.navigateByUrl('/auth/login');
    else if (!this.auth.needsEmailVerification()) void this.continueOn();
    this.startCooldown(); // the registration step already sent one email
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

  async check(): Promise<void> {
    this.error.set('');
    this.message.set('');
    this.checking.set(true);
    try {
      if (await this.auth.refreshEmailVerification()) await this.continueOn();
      else this.error.set('This email address is not verified yet. Open the link in the email, then try again.');
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'We could not check your email. Please try again.');
    } finally {
      this.checking.set(false);
    }
  }

  async resend(): Promise<void> {
    if (this.wait() > 0 || this.sending()) return;
    this.error.set('');
    this.sending.set(true);
    try {
      await this.auth.resendVerificationEmail();
      this.message.set('We sent a new verification email.');
      this.startCooldown();
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'We could not send the email. Please try again.');
    } finally {
      this.sending.set(false);
    }
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/auth/login');
  }

  private async continueOn(): Promise<void> {
    const me = this.auth.user();
    await this.router.navigateByUrl(me ? landingUrl(me) : '/');
  }
}
