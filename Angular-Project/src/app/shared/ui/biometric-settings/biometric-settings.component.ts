import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { AuthFailure, AuthService } from '../../../core/auth/auth.service';
import type { BiometricMethod } from '../../../core/auth/biometric-store';
import { BiometricService, FACE_DISABLED_REASON, FACE_SIGN_IN_ENABLED } from '../../../core/auth/biometric.service';
import { BiometricError } from '../../../core/auth/webauthn.service';
import { BiometricVisualComponent } from '../biometric-visual/biometric-visual.component';
import type { ScanState } from '../biometric-visual/biometric-visual.component';
import { FaceCaptureComponent } from '../face-capture/face-capture.component';
import type { FaceCaptureResult } from '../face-capture/face-capture.component';

interface Card {
  /** Unique per card (Face ID and Fingerprint share one method). */
  id: string;
  /** What the service turns on or removes. */
  method: BiometricMethod;
  /** i18n keys */
  titleKey: string;
  hintKey: string;
  /** Picture shown on the card. */
  icon: BiometricMethod;
}

/**
 * Device unlock settings (BIO-04): check availability, turn on, see the status, remove. Turning on or removing needs the
 * password to be confirmed first. Used by the enrollment step after registration and by My Profile.
 *
 * Face ID and Fingerprint are two cards (the member's choice) backed by ONE device passkey: the DEVICE verifies the user
 * (Face ID, Windows Hello face, Touch ID or another fingerprint, or the screen lock: the device decides, the page cannot).
 * A second passkey for the same account would replace the first on most devices, so turning on either card turns on
 * both, removing either removes both, and the cards say so. The old browser-camera face matcher is switched off (see FACE_SIGN_IN_ENABLED); its card only appears
 * when old face data is still saved, so it can be removed.
 */
@Component({
  selector: 'app-biometric-settings',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, BiometricVisualComponent, FaceCaptureComponent],
  templateUrl: './biometric-settings.component.html',
  styleUrls: ['./biometric-settings.component.css'],
})
export class BiometricSettingsComponent implements OnInit {
  readonly bio = inject(BiometricService);
  private readonly auth = inject(AuthService);
  /** Emitted each time setting up a method fails. */
  @Output() readonly failed = new EventEmitter<void>();
  /** Emitted once the support check is done. */
  @Output() readonly checked = new EventEmitter<boolean>();

  readonly faceOff = !FACE_SIGN_IN_ENABLED;
  readonly faceReason = FACE_DISABLED_REASON;
  readonly cards = computed<Card[]>(() => {
    const list: Card[] = [
      this.bio.mode === 'provider'
        ? { id: 'passkey', method: 'fingerprint', titleKey: 'bio.passkey', hintKey: 'bio.passkey-hint', icon: 'fingerprint' }
        : { id: 'face-id', method: 'fingerprint', titleKey: 'bio.face-id', hintKey: 'bio.face-id-hint', icon: 'face' },
    ];
    if (this.bio.mode === 'device') list.push({ id: 'fingerprint', method: 'fingerprint', titleKey: 'bio.fingerprint', hintKey: 'bio.fingerprint-hint', icon: 'fingerprint' });
    if (!this.faceOff || this.bio.enrolled().includes('face')) {
      list.push({ id: 'camera-face', method: 'face', titleKey: 'bio.face-camera', hintKey: this.faceOff ? 'bio.face-camera-off' : 'bio.face-camera-hint', icon: 'face' });
    }
    return list;
  });
  /** null while checking */
  readonly supported = signal<Record<BiometricMethod, boolean> | null>(null);
  /** The camera panel is open for enrolment. */
  readonly capturing = signal(false);
  readonly active = signal<BiometricMethod | null>(null);
  readonly state = signal<ScanState>('idle');
  readonly message = signal<{ ok: boolean; text: string } | null>(null);
  /** Set while the password has to be confirmed before turning a method on or removing it. */
  readonly ask = signal<{ method: BiometricMethod; action: 'enable' | 'remove' } | null>(null);
  readonly confirming = signal(false);

  async ngOnInit(): Promise<void> {
    const can = await this.bio.support();
    this.supported.set(can);
    this.checked.emit(can.face || can.fingerprint);
  }

  stateOf(method: BiometricMethod): ScanState {
    return this.active() === method ? this.state() : 'idle';
  }

  /** When a method was turned on, as a short date, or ''. */
  since(method: BiometricMethod): string {
    const at = this.bio.enrolledSince(method);
    return at ? new Date(at).toLocaleDateString() : '';
  }

  async enable(method: BiometricMethod): Promise<void> {
    this.message.set(null);
    if (method === 'face') {
      this.message.set({ ok: false, text: FACE_DISABLED_REASON });
      return;
    }
    if (!this.auth.recentlyConfirmed()) {
      this.ask.set({ method, action: 'enable' });
      return;
    }
    this.active.set(method);
    this.state.set('scanning');
    try {
      await this.bio.enrollFingerprint();
      this.succeed(
        this.bio.mode === 'provider'
          ? 'Passkey linked. You can now sign in without your password.'
          : 'Face ID and Fingerprint are on (they share one device passkey). After you log out on this device, use either on the login page. Your password still works.',
      );
    } catch (err) {
      this.fail(err);
    }
  }

  /** Face capture is only reachable when face sign-in is on; the service refuses to store anything otherwise. */
  onFaceDone(result: FaceCaptureResult): void {
    this.capturing.set(false);
    if (result.mode !== 'enroll') return;
    try {
      this.bio.saveFace(result.descriptors);
      this.succeed('Face ID is on. After you log out on this device, use it on the login page.');
    } catch (err) {
      this.fail(err);
    }
  }

  async disable(method: BiometricMethod): Promise<void> {
    this.message.set(null);
    if (method !== 'face' && !this.auth.recentlyConfirmed()) {
      this.ask.set({ method, action: 'remove' });
      return;
    }
    this.active.set(null);
    this.state.set('idle');
    try {
      await this.bio.remove(method);
      this.message.set({
        ok: true,
        text: method === 'face' ? 'Saved face data removed from this browser.' : 'Face ID and Fingerprint removed from this account on this device. Your device may still list the passkey in its own settings.',
      });
    } catch (err) {
      this.message.set({ ok: false, text: this.reason(err) });
    }
  }

  /** Checks the password with Firebase. The action itself is a separate click, so the browser still sees a user gesture. */
  async confirm(password: string): Promise<void> {
    const pending = this.ask();
    if (!pending || this.confirming()) return;
    if (!password) {
      this.message.set({ ok: false, text: 'Enter your password.' });
      return;
    }
    this.confirming.set(true);
    try {
      await this.auth.confirmPassword(password);
      this.ask.set(null);
      this.message.set({ ok: true, text: `Password confirmed. Press ${pending.action === 'enable' ? 'Set up' : 'Remove'} again.` });
    } catch (err) {
      this.message.set({ ok: false, text: this.reason(err) });
    } finally {
      this.confirming.set(false);
    }
  }

  cancelAsk(): void {
    this.ask.set(null);
    this.message.set(null);
  }

  private succeed(text: string): void {
    this.state.set('success');
    this.message.set({ ok: true, text });
  }

  private fail(err: unknown): void {
    this.state.set('error');
    this.message.set({ ok: false, text: this.reason(err) });
    this.failed.emit();
  }

  private reason(err: unknown): string {
    return err instanceof BiometricError || err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.';
  }
}
