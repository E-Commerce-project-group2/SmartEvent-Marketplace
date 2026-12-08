import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { landingUrl } from '../../../../../core/auth/auth.models';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BiometricService } from '../../../../../core/auth/biometric.service';

const FAILURES_BEFORE_FALLBACK = 3;

/**
 * Enrollment step after registration. On a supported device one method is required to continue; an
 * unsupported device (or one that keeps failing) falls back to email and password.
 */
@Component({
  selector: 'app-enroll',
  standalone: false,
  templateUrl: './enroll.component.html',
  styleUrls: ['../../auth-shell.css'],
})
export class EnrollComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly bio = inject(BiometricService);

  readonly user = this.auth.user;
  readonly supported = signal<boolean | null>(null);
  private readonly failures = signal(0);

  get canUsePassword(): boolean {
    return this.supported() === false || this.failures() >= FAILURES_BEFORE_FALLBACK;
  }

  onFailed(): void {
    this.failures.update((n) => n + 1);
  }

  async proceed(): Promise<void> {
    const me = this.user();
    if (!me) return;
    this.bio.skipEnrollment(); // either a method is on, or the password fallback applies
    await this.router.navigateByUrl(landingUrl(me));
  }

  async signOut(): Promise<void> {
    await this.auth.signOut(true);
    await this.router.navigateByUrl('/auth/login');
  }
}
