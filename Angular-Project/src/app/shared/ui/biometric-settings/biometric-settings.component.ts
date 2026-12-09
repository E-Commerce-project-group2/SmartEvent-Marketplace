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
 * Face ID and Fingerprint settings (BIO-04): check availability, turn on, see the status, remove. Turning on, loading a face
 * file or removing Fingerprint needs the password to be confirmed first. Used by the enrolment step after registration
 * and by My Profile.
 * - Face ID: the browser camera (no liveness check: a photo could pass). The face numbers are saved in this browser and to
 *   a JSON file on this computer, and can be loaded back from that file.
 * - Fingerprint: a device passkey. The DEVICE decides whether it checks the finger, the face or its PIN; the page cannot.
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
    const list: Card[] = [];
    if (!this.faceOff || this.bio.enrolled().includes('face')) {
      list.push({ id: 'face-id', method: 'face', titleKey: 'bio.face-id', hintKey: this.faceOff ? 'bio.face-camera-off' : 'bio.face-id-camera-hint', icon: 'face' });
    }
    list.push(
      this.bio.mode === 'provider'
        ? { id: 'passkey', method: 'fingerprint', titleKey: 'bio.passkey', hintKey: 'bio.passkey-hint', icon: 'fingerprint' }
        : { id: 'fingerprint', method: 'fingerprint', titleKey: 'bio.fingerprint', hintKey: 'bio.fingerprint-hint', icon: 'fingerprint' },
    );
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
  readonly ask = signal<{ method: BiometricMethod; action: 'enable' | 'remove' | 'load' } | null>(null);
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
    if (method === 'face' && this.faceOff) {
      this.message.set({ ok: false, text: FACE_DISABLED_REASON });
      return;
    }
    if (!this.auth.recentlyConfirmed()) {
      this.ask.set({ method, action: 'enable' });
      return;
    }
    if (method === 'face') {
      this.capturing.set(true); // the camera panel calls onFaceDone with the samples
      return;
    }
    this.active.set(method);
    this.state.set('scanning');
    try {
      await this.bio.enrollFingerprint();
      this.succeed(
        this.bio.mode === 'provider'
          ? 'Passkey linked. You can now sign in without your password.'
          : 'Fingerprint is on. After you log out on this device, use it on the login page. Your password still works.',
      );
    } catch (err) {
      this.fail(err);
    }
  }

  /** After the camera panel collected the samples: saves them here and to the face file on this computer. */
  async onFaceDone(result: FaceCaptureResult): Promise<void> {
    this.capturing.set(false);
    if (result.mode !== 'enroll') return;
    try {
      this.bio.saveFace(result.descriptors);
    } catch (err) {
      this.fail(err);
      return;
    }
    let saved = false;
    try {
      saved = await this.bio.autoSaveFaceFile();
    } catch {
      saved = false;
    }
    if (saved) {
      this.succeed('Face ID is on. Your face was also saved to a file on this computer, so you can load it again if it is lost. After you log out on this device, use Face ID on the login page.');
    } else {
      this.succeed('Face ID is on. The face file was not saved; press Save to file to keep a copy. After you log out on this device, use Face ID on the login page.');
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
        text: method === 'face' ? 'Saved face data removed from this browser.' : 'Fingerprint removed from this account on this device. Your device may still list the passkey in its own settings.',
      });
    } catch (err) {
      this.message.set({ ok: false, text: this.reason(err) });
    }
  }

  /** Opens the file picker for a face file saved earlier (after the password is confirmed). */
  pickFaceFile(input: HTMLInputElement): void {
    this.message.set(null);
    if (!this.auth.recentlyConfirmed()) {
      this.ask.set({ method: 'face', action: 'load' });
      return;
    }
    input.value = '';
    input.click();
  }

  async loadFaceFile(file: File | null | undefined): Promise<void> {
    if (!file) return;
    try {
      await this.bio.loadFaceFile(file);
      this.succeed('Face ID loaded from your file. After you log out on this device, use Face ID on the login page.');
    } catch (err) {
      this.fail(err);
    }
  }

  /** Writes the face file again (the browser asks where the first time). */
  async saveFaceFile(): Promise<void> {
    try {
      if (!(await this.bio.autoSaveFaceFile())) return; // the file dialog was cancelled
      this.message.set({ ok: true, text: 'Face file saved on this computer. Keep it private: it holds your face numbers.' });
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
      this.message.set({ ok: true, text: pending.action === 'enable' ? 'Password confirmed. Press Set up again.' : pending.action === 'load' ? 'Password confirmed. Press Load from file again.' : 'Password confirmed. Press Remove again.' });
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
