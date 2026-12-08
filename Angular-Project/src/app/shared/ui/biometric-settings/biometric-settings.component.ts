import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { AuthFailure } from '../../../core/auth/auth.service';
import type { BiometricMethod } from '../../../core/auth/biometric-store';
import { BiometricService } from '../../../core/auth/biometric.service';
import { BiometricError } from '../../../core/auth/webauthn.service';
import { BiometricVisualComponent } from '../biometric-visual/biometric-visual.component';
import type { ScanState } from '../biometric-visual/biometric-visual.component';
import { FaceCaptureComponent } from '../face-capture/face-capture.component';
import type { FaceCaptureResult } from '../face-capture/face-capture.component';

/**
 * Face and fingerprint cards: turn on, remove and set up again (BIO-04).
 * Used by the enrollment step after registration and by My Profile.
 */
@Component({
  selector: 'app-biometric-settings',
  standalone: true,
  imports: [CommonModule, BiometricVisualComponent, FaceCaptureComponent],
  templateUrl: './biometric-settings.component.html',
  styleUrls: ['./biometric-settings.component.css'],
})
export class BiometricSettingsComponent implements OnInit {
  readonly bio = inject(BiometricService);
  /** Emitted each time setting up a method fails. */
  @Output() readonly failed = new EventEmitter<void>();
  /** Emitted once the support check is done. */
  @Output() readonly checked = new EventEmitter<boolean>();

  readonly cards: { method: BiometricMethod; title: string; hint: string }[] = [
    { method: 'face', title: 'Face', hint: 'Your camera, no PIN' },
    { method: 'fingerprint', title: 'Fingerprint', hint: 'Your device sensor' },
  ];
  /** null while checking */
  readonly supported = signal<Record<BiometricMethod, boolean> | null>(null);
  /** The camera panel is open for enrolment. */
  readonly capturing = signal(false);
  readonly active = signal<BiometricMethod | null>(null);
  readonly state = signal<ScanState>('idle');
  readonly message = signal<{ ok: boolean; text: string } | null>(null);

  async ngOnInit(): Promise<void> {
    const can = await this.bio.support();
    this.supported.set(can);
    this.checked.emit(can.face || can.fingerprint);
  }

  stateOf(method: BiometricMethod): ScanState {
    return this.active() === method ? this.state() : 'idle';
  }

  async enable(method: BiometricMethod): Promise<void> {
    this.message.set(null);
    this.active.set(method);
    if (method === 'face') {
      this.state.set('idle');
      this.capturing.set(true);
      return;
    }
    this.state.set('scanning');
    try {
      await this.bio.enrollFingerprint();
      this.succeed(
        this.bio.mode === 'provider'
          ? 'Passkey linked. You can now sign in without your password.'
          : 'Fingerprint is on. After you log out on this device, use it on the login page.',
      );
    } catch (err) {
      this.fail(err);
    }
  }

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
    this.active.set(null);
    this.state.set('idle');
    try {
      await this.bio.remove(method);
      this.message.set({ ok: true, text: method === 'face' ? 'Face ID removed from this device.' : 'Fingerprint removed.' });
    } catch (err) {
      this.message.set({ ok: false, text: this.reason(err) });
    }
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
