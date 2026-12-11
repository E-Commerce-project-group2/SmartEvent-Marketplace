import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { landingUrl } from '../../../../../core/auth/auth.models';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BiometricService } from '../../../../../core/auth/biometric.service';

/**
 * Optional device-unlock step after registration. Email and password always work, so it can be skipped, and a
 * device without a built-in unlock (or one that fails or is cancelled) simply continues with the password.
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
  private readonly route = inject(ActivatedRoute);
  readonly bio = inject(BiometricService);

  readonly user = this.auth.user;
  readonly supported = signal<boolean | null>(null);
  private failures = 0;

  /** Device unlock is optional: email and password always work, so continuing without it is always allowed. */
  get canUsePassword(): boolean {
    return true;
  }

  onFailed(): void {
    this.failures++;
  }

  async proceed(): Promise<void> {
    const me = this.user();
    if (!me) return;
    this.bio.skipEnrollment(); // either a method is on, or the password fallback applies
    // a page asked for before sign up (checkout, for example) is followed when this account may use it
    await this.router.navigateByUrl(landingUrl(me, this.route.snapshot.queryParamMap.get('returnUrl')));
  }

  async signOut(): Promise<void> {
    await this.auth.signOut(true);
    await this.router.navigateByUrl('/auth/login');
  }
}
