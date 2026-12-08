import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { buildFaceBackup, restoreFaceBackup } from '../../../core/biometrics/biometric-store';
import { BiometricService } from '../../../core/biometrics/biometric.service';
import { BiometricError } from '../../../core/biometrics/webauthn.service';
import { FaceCaptureComponent } from '../face-capture/face-capture.component';
import type { FaceCaptureResult } from '../face-capture/face-capture.component';

/** Biometric settings (BIO-04): turn fingerprint and Face ID on or off for THIS device. */
@Component({
  selector: 'app-biometric-settings',
  standalone: true,
  imports: [CommonModule, FaceCaptureComponent],
  templateUrl: './biometric-settings.component.html',
  styleUrls: ['./biometric-settings.component.css'],
})
export class BiometricSettingsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly bio = inject(BiometricService);

  /** Set by the register flow: "fingerprint" or "face" starts that setup right away. */
  @Input() autoEnroll: string | null = null;

  readonly fingerprintSupported = signal(false);
  readonly faceSupported = this.bio.isFaceSupported();
  readonly fingerprintOn = signal(false);
  readonly faceOn = signal(false);
  readonly capturing = signal(false);
  readonly busy = signal(false);
  readonly message = signal<{ ok: boolean; text: string } | null>(null);

  async ngOnInit(): Promise<void> {
    this.fingerprintSupported.set(await this.bio.isFingerprintSupported());
    this.refresh();
    if (this.autoEnroll === 'face' && this.faceSupported && !this.faceOn()) this.capturing.set(true);
  }

  private refresh(): void {
    const me = this.auth.user();
    if (!me) return;
    const m = this.bio.methods(me.id);
    this.fingerprintOn.set(m.fingerprint);
    this.faceOn.set(m.face);
  }

  async enableFingerprint(): Promise<void> {
    const me = this.auth.user();
    if (!me) return;
    this.message.set(null);
    this.busy.set(true);
    try {
      await this.bio.enrollFingerprint(me);
      this.message.set({ ok: true, text: 'Fingerprint sign-in is on for this device.' });
    } catch (err) {
      this.message.set({ ok: false, text: err instanceof BiometricError ? err.message : 'Could not set up fingerprint sign-in.' });
    } finally {
      this.busy.set(false);
      this.refresh();
    }
  }

  disableFingerprint(): void {
    const me = this.auth.user();
    if (!me) return;
    this.bio.removeFingerprint(me.id);
    this.message.set({ ok: true, text: 'Fingerprint sign-in removed from this device.' });
    this.refresh();
  }

  startFace(): void {
    this.message.set(null);
    this.capturing.set(true);
  }

  onFaceDone(result: FaceCaptureResult): void {
    const me = this.auth.user();
    this.capturing.set(false);
    if (!me || result.mode !== 'enroll') return;
    try {
      this.bio.saveFace(me.id, result.descriptors);
      this.message.set({ ok: true, text: 'Face ID is on for this device.' });
    } catch (err) {
      this.message.set({ ok: false, text: err instanceof Error ? err.message : 'Could not save Face ID.' });
    }
    this.refresh();
  }

  disableFace(): void {
    const me = this.auth.user();
    if (!me) return;
    this.bio.removeFace(me.id);
    this.message.set({ ok: true, text: 'Face ID removed from this device.' });
    this.refresh();
  }

  /** Saves every face on this device to a JSON file the user keeps. */
  exportFaces(): void {
    const backup = buildFaceBackup();
    if (!Object.keys(backup.faces).length) {
      this.message.set({ ok: false, text: 'There is no Face ID on this device to save yet.' });
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartevent-faces-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    this.message.set({ ok: true, text: 'Saved. Keep this file private: anyone who has it could use it to sign in as you on a device where you are signed in.' });
  }

  async importFaces(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const n = restoreFaceBackup(await file.text());
      this.message.set({ ok: true, text: n + ' face(s) restored on this device.' });
    } catch (err) {
      this.message.set({ ok: false, text: err instanceof Error ? err.message : 'Could not read the file.' });
    }
    this.refresh();
  }

  disableAll(): void {
    const me = this.auth.user();
    if (!me) return;
    this.bio.removeAll(me.id);
    this.message.set({ ok: true, text: 'All biometric sign-in removed from this device.' });
    this.refresh();
  }
}
