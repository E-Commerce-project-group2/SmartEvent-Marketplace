import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { FACE_MATCH_DISTANCE, FaceService } from '../../../core/biometrics/face.service';
import type { FaceEnrollment } from '../../../core/biometrics/biometric-store';
import { BiometricError } from '../../../core/biometrics/webauthn.service';
import { SharedModule } from '../../shared.module';

export type FaceCaptureResult =
  | { mode: 'enroll'; descriptors: number[][] }
  | { mode: 'verify'; matched: true };

const SAMPLES = 3;
const TIMEOUT_MS = 25000;
const MAX_MISMATCHES = 4;

/**
 * Camera panel for Face ID. mode "enroll" records 3 samples; mode "verify" compares with `enrolled`.
 * Both first ask for one blink (basic liveness: a still photo cannot blink).
 */
@Component({
  selector: 'app-face-capture',
  standalone: true,
  imports: [CommonModule, SharedModule],
  // Presentation only: the shared modal gives the frame, title, close button, Escape, focus handling and scroll lock.
  template: `
    <app-modal [open]="true" title="Face ID" size="sm" [closeOnBackdrop]="false" (closed)="cancel()">
      <div class="face">
        <div class="video-wrap">
          <video #video playsinline muted aria-label="Camera preview"></video>
          <div class="ring" [class.ok]="phase() === 'done'" [class.busy]="phase() === 'loading'"></div>
        </div>
        <p class="msg" role="status" aria-live="polite">{{ message() }}</p>
        <p class="form-error" role="alert" *ngIf="error()">{{ error() }}</p>
        <p class="note text-caption text-muted">Your camera image stays in this browser. Nothing is uploaded or saved as a picture.</p>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn btn-primary" (click)="retry()" *ngIf="error()">Try again</button>
        <button type="button" class="btn btn-secondary" (click)="cancel()">Cancel</button>
      </ng-container>
    </app-modal>
  `,
  styles: [
    `
      .face { text-align: center; }
      .video-wrap { position: relative; width: 260px; max-width: 100%; aspect-ratio: 1; margin: var(--space-2) auto var(--space-5); }
      video { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; background: var(--primary); transform: scaleX(-1); }
      .ring { position: absolute; inset: -4px; border-radius: 50%; border: 4px solid var(--focus-ring); pointer-events: none; }
      .ring.ok { border-color: var(--success); }
      .ring.busy { border-style: dashed; }
      .msg { min-height: 1.4em; margin: 0 0 var(--space-2); font-weight: 600; }
      .note { margin: 0; }
    `,
  ],
})
export class FaceCaptureComponent implements OnInit, OnDestroy {
  private readonly face = inject(FaceService);
  private readonly zone = inject(NgZone);

  @Input() mode: 'enroll' | 'verify' = 'verify';
  @Input() enrolled: FaceEnrollment | null = null;
  @Output() readonly done = new EventEmitter<FaceCaptureResult>();
  @Output() readonly cancelled = new EventEmitter<void>();
  @ViewChild('video', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;

  readonly phase = signal<'loading' | 'blink' | 'capture' | 'done'>('loading');
  readonly message = signal('Starting the camera…');
  readonly error = signal('');

  private stream: MediaStream | null = null;
  private run = 0; // bumped on retry / destroy so an old loop stops

  ngOnInit(): void {
    void this.start();
  }

  ngOnDestroy(): void {
    this.run++;
    this.face.closeCamera(this.stream);
  }

  retry(): void {
    void this.start();
  }

  cancel(): void {
    this.run++;
    this.face.closeCamera(this.stream);
    this.cancelled.emit();
  }

  private async start(): Promise<void> {
    const id = ++this.run;
    this.error.set('');
    this.phase.set('loading');
    this.message.set('Starting the camera…');
    if (this.mode === 'verify' && !this.enrolled) {
      this.error.set('Face ID is not set up on this device.');
      return;
    }
    try {
      this.face.closeCamera(this.stream);
      this.stream = await this.face.openCamera(this.videoRef.nativeElement);
      this.message.set('Loading face recognition…');
      const api = await this.face.load();
      if (id !== this.run) return;
      // detection runs outside Angular so every frame does not trigger change detection
      await this.zone.runOutsideAngular(() => this.loop(api, id));
    } catch (err) {
      if (id !== this.run) return;
      this.error.set(err instanceof BiometricError ? err.message : 'Face ID failed. Please try again.');
      this.face.closeCamera(this.stream);
    }
  }

  private say(phase: 'blink' | 'capture' | 'done', text: string): void {
    this.zone.run(() => {
      this.phase.set(phase);
      this.message.set(text);
    });
  }

  private async loop(api: typeof import('@vladmandic/face-api'), id: number): Promise<void> {
    const video = this.videoRef.nativeElement;
    const options = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
    const started = Date.now();
    let baseline = 0;
    let sawClosed = false;
    let blinked = false;
    let mismatches = 0;
    const samples: number[][] = [];
    let lastSample = 0;
    this.say('blink', 'Look at the camera and blink once.');

    while (id === this.run) {
      if (Date.now() - started > TIMEOUT_MS) throw new BiometricError('failed', 'We could not see your face clearly. Try again with better light.');
      const det = await api.detectSingleFace(video, options).withFaceLandmarks(true).withFaceDescriptor();
      if (id !== this.run) return;
      if (!det || det.detection.score < 0.6) {
        this.say(blinked ? 'capture' : 'blink', 'Center your face in the circle.');
        await new Promise((r) => setTimeout(r, 120));
        continue;
      }
      const ear = this.face.eyeAspectRatio(api, det.landmarks);
      if (!blinked) {
        baseline = Math.max(baseline * 0.98, ear); // slowly decaying "eyes open" level
        if (ear < baseline * 0.72) sawClosed = true;
        else if (sawClosed && ear > baseline * 0.85) {
          blinked = true;
          this.say('capture', this.mode === 'enroll' ? 'Good. Hold still while we learn your face…' : 'Good. Checking…');
        }
        continue;
      }
      const descriptor = Array.from(det.descriptor);
      if (this.mode === 'enroll') {
        if (Date.now() - lastSample < 600) continue;
        lastSample = Date.now();
        samples.push(descriptor);
        this.say('capture', `Hold still… ${samples.length}/${SAMPLES}`);
        if (samples.length >= SAMPLES) {
          this.finish({ mode: 'enroll', descriptors: samples });
          return;
        }
      } else {
        const d = this.face.bestDistance(descriptor, this.enrolled!);
        if (d <= FACE_MATCH_DISTANCE) {
          this.finish({ mode: 'verify', matched: true });
          return;
        }
        if (++mismatches >= MAX_MISMATCHES) throw new BiometricError('failed', 'This face does not match. Use your password instead.');
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  private finish(result: FaceCaptureResult): void {
    this.face.closeCamera(this.stream);
    this.zone.run(() => {
      this.phase.set('done');
      this.message.set(result.mode === 'enroll' ? 'Face saved on this device.' : 'Face recognized.');
      this.done.emit(result);
    });
  }
}
