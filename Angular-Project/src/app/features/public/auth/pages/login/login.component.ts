import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { landingUrl } from '../../../../../core/auth/auth.models';
import type { AppUser } from '../../../../../core/auth/auth.models';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';
import type { BiometricMethod } from '../../../../../core/auth/biometric-store';
import { BiometricService, FACE_SIGN_IN_ENABLED } from '../../../../../core/auth/biometric.service';
import { FaceService } from '../../../../../core/auth/face.service';
import { BiometricError } from '../../../../../core/auth/webauthn.service';
import type { ScanState } from '../../../../../shared/ui/biometric-visual/biometric-visual.component';
import type { FaceCaptureResult } from '../../../../../shared/ui/face-capture/face-capture.component';
import { emailValidator } from '../../../../../shared/validators';

/** Hybrid sign in: face, fingerprint, or email and password. */
@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrls: ['../../auth-shell.css', './login.component.css', './login-scan.css'],
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly bio = inject(BiometricService);
  private readonly face = inject(FaceService);

  /** Account whose session is waiting on this device (device mode). */
  readonly locked = this.auth.lockedAccount;
  /**
   * Face ID: the browser camera compares the face with the one saved for the account waiting on this device (no liveness
   * check, see FACE_SIGN_IN_ENABLED). Fingerprint: the device passkey; the device decides whether it checks the finger,
   * the face or its PIN. Both only unlock the session saved here; the password always works.
   */
  readonly methods: { method: BiometricMethod; titleKey: string; hintKey: string; icon: BiometricMethod }[] = [
    ...(FACE_SIGN_IN_ENABLED ? [{ method: 'face' as const, titleKey: 'bio.face-id', hintKey: 'bio.face-id-camera-hint', icon: 'face' as const }] : []),
    this.bio.mode === 'provider'
      ? { method: 'fingerprint', titleKey: 'bio.passkey', hintKey: 'bio.passkey-hint', icon: 'fingerprint' }
      : { method: 'fingerprint', titleKey: 'bio.fingerprint', hintKey: 'bio.fingerprint-hint', icon: 'fingerprint' },
  ];
  /** Picture of the button that started the scan. */
  readonly scanIcon = signal<BiometricMethod>('fingerprint');
  readonly supported = signal<Record<BiometricMethod, boolean> | null>(null);
  /** The method being verified; while set, the scan view replaces the form. */
  readonly scan = signal<BiometricMethod | null>(null);
  readonly scanState = signal<ScanState>('idle');
  readonly scanError = signal('');
  /** The camera panel is looking for the saved face. */
  readonly camera = signal(false);
  faceCandidates: ReturnType<BiometricService['faceCandidates']> = [];

  readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly loading = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  /** Set when a saved session could not be restored or an administrator ended it (suspension, rejection). */
  readonly notice = this.auth.sessionNotice;

  get email() {
    return this.form.controls.email;
  }
  get password() {
    return this.form.controls.password;
  }

  constructor() {
    void this.bio.support().then((can) => this.supported.set(can));
    // warm up Face ID in the background so the scan starts quickly
    if (this.bio.canSignIn('face')) this.face.preload();
  }

  /** The page the visitor asked for before signing in; kept when they choose to create an account instead. */
  get returnUrl(): string | null {
    return this.route.snapshot.queryParamMap.get('returnUrl');
  }

  available(method: BiometricMethod): boolean {
    return !!this.supported()?.[method] && this.bio.canSignIn(method);
  }

  async submit(): Promise<void> {
    if (this.loading()) return; // a second click or Enter while signing in does nothing
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      await this.enter(await this.auth.signIn(email.trim(), password));
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  async verify(method: BiometricMethod, icon: BiometricMethod = this.scanIcon()): Promise<void> {
    this.scanIcon.set(icon);
    this.error.set('');
    this.scanError.set('');
    this.scan.set(method);
    this.scanState.set('scanning');
    if (method === 'face') {
      this.faceCandidates = this.bio.faceCandidates();
      this.camera.set(true);
      return;
    }
    await this.finish(() => this.bio.signInWithFingerprint());
  }

  async onFaceMatched(result: FaceCaptureResult): Promise<void> {
    this.camera.set(false);
    if (result.mode === 'verify') await this.finish(() => this.bio.signInWithFace(result.userId));
  }

  closeScan(): void {
    this.camera.set(false);
    this.scan.set(null);
  }

  private async finish(signIn: () => Promise<AppUser>): Promise<void> {
    try {
      const profile = await signIn();
      this.scanState.set('success'); // only after a real Firebase session exists
      await new Promise((resolve) => setTimeout(resolve, 1200)); // let the user see the confirmation
      await this.enter(profile);
    } catch (err) {
      this.scanState.set('error');
      this.scanError.set(err instanceof BiometricError || err instanceof AuthFailure ? err.message : 'Sign in failed. Use your password.');
    }
  }

  private enter(profile: AppUser): Promise<boolean> {
    // pending or rejected business -> approval page, else a safe returnUrl or the role's home
    return this.router.navigateByUrl(landingUrl({ ...profile, status: this.auth.effectiveStatus() ?? profile.status }, this.route.snapshot.queryParamMap.get('returnUrl')));
  }
}
