import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { FaceService } from '../../../core/biometrics/face.service';
import type { FaceEnrollment } from '../../../core/biometrics/biometric-store';
import { BiometricError } from '../../../core/biometrics/webauthn.service';

export type FaceCaptureResult =
  | { mode: 'enroll'; descriptors: number[][] }
  | { mode: 'verify'; matched: true; userId: string };

const SAMPLES = 8; // enrolment takes several looks (slightly different angles) so recognition is reliable
const TIMEOUT_MS = 25000;
const MAX_MISMATCHES = 15;

/**
 * Camera panel for Face ID. mode "enroll" records 3 samples; mode "verify" compares with `enrolled`.
 * No blink check: recognition starts as soon as a face is seen (fast). A printed photo could fool it, so the password stays the fallback.
 */
@Component({
  selector: 'app-face-capture',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="panel" role="dialog" aria-label="Face ID">
      <div class="video-wrap">
        <video #video playsinline muted aria-label="Camera preview"></video>
        <div class="ring" [class.ok]="phase() === 'done'" [class.busy]="phase() === 'loading'"></div>
      </div>
      <p class="msg" role="status" aria-live="polite">{{ message() }}</p>
      <p class="err" role="alert" *ngIf="error()">{{ error() }}</p>
      <div class="actions">
        <button type="button" (click)="retry()" *ngIf="error()">Try again</button>
        <button type="button" (click)="cancel()">Cancel</button>
      </div>
      <p class="note">Your camera image stays in this browser. Nothing is uploaded or saved as a picture.</p>
    </div>
  `,
  styles: [
    `
      .panel { max-width: 340px; margin: 8px auto; text-align: center; font-family: system-ui, sans-serif; }
      .video-wrap { position: relative; width: 260px; height: 260px; margin: 0 auto; }
      video { width: 260px; height: 260px; object-fit: cover; border-radius: 50%; background: #111827; transform: scaleX(-1); }
      .ring { position: absolute; inset: -4px; border-radius: 50%; border: 4px solid #a5b4fc; pointer-events: none; }
      .ring.ok { border-color: #16a34a; }
      .ring.busy { border-style: dashed; }
      .msg { font-weight: 600; min-height: 1.4em; }
      .err { color: #b91c1c; font-size: 14px; }
      .note { color: #6b7280; font-size: 12px; }
      .actions { display: flex; gap: 8px; justify-content: center; }
      button { padding: 6px 16px; border: 1px solid #d1d5db; border-radius: 8px; background: #fff; cursor: pointer; }
    `,
  ],
})
export class FaceCaptureComponent implements OnInit, OnDestroy {
  private readonly face = inject(FaceService);
  private readonly zone = inject(NgZone);

  @Input() mode: 'enroll' | 'verify' = 'verify';
  /** verify mode: everyone enrolled on this device; the match tells who it is. */
  @Input() candidates: { userId: string; enrollment: FaceEnrollment }[] = [];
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
    if (this.mode === 'verify' && !this.candidates.length) {
      this.error.set('Face ID is not set up on this device.');
      return;
    }
    try {
      this.face.closeCamera(this.stream);
      // camera and models start together (the models are usually already preloaded)
      const lib = this.face.load();
      lib.catch(() => undefined);
      this.stream = await this.face.openCamera(this.videoRef.nativeElement);
      this.message.set('Loading face recognition…');
      const api = await lib;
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
    if (this.phase() === phase && this.message() === text) return; // do not re-render every frame
    this.zone.run(() => {
      this.phase.set(phase);
      this.message.set(text);
    });
  }

  private async loop(api: typeof import('@vladmandic/face-api'), id: number): Promise<void> {
    const video = this.videoRef.nativeElement;
    // small input while looking for the blink (fast frames), bigger input for the descriptor that is compared
    const fast = new api.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 });
    const precise = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
    const started = Date.now();
    let baseline = 0;
    let sawClosed = false;
    let blinked = true; // blink check removed on purpose: scan and match straight away
    let mismatches = 0;
    const samples: number[][] = [];
    let lastSample = 0;
    this.say('capture', this.mode === 'enroll' ? 'Look at the camera. Turn your head slowly a little left and right.' : 'Look at the camera…');

    while (id === this.run) {
      if (Date.now() - started > TIMEOUT_MS) throw new BiometricError('failed', 'We could not see your face clearly. Try again with better light.');
      // the descriptor network is the slow part, so it only runs after the blink
      const det = blinked
        ? await api.detectSingleFace(video, precise).withFaceLandmarks(true).withFaceDescriptor()
        : await api.detectSingleFace(video, fast).withFaceLandmarks(true);
      if (id !== this.run) return;
      if (!det) {
        this.say(blinked ? 'capture' : 'blink', 'No face found. Look straight at the camera with good light.');
        await new Promise((r) => setTimeout(r, 0));
        continue;
      }
      const ear = this.face.eyeAspectRatio(api, det.landmarks);
      if (!blinked) {
        this.say('blink', 'Face found. Now blink once, slowly.');
        baseline = Math.max(baseline * 0.985, ear); // slowly decaying "eyes open" level
        if (ear < baseline * 0.82) sawClosed = true;
        else if (sawClosed && ear > baseline * 0.9) {
          blinked = true;
          this.say('capture', this.mode === 'enroll' ? 'Good. Hold still while we learn your face…' : 'Good. Checking…');
        }
        continue;
      }
      const descriptor = Array.from((det as unknown as { descriptor: Float32Array }).descriptor);
      if (this.mode === 'enroll') {
        if (Date.now() - lastSample < 350) continue;
        lastSample = Date.now();
        samples.push(descriptor);
        this.say('capture', `Saving your face… ${samples.length}/${SAMPLES}. Keep looking and turn slowly.`);
        if (samples.length >= SAMPLES) {
          this.finish({ mode: 'enroll', descriptors: samples });
          return;
        }
      } else {
        const match = this.face.bestMatch(descriptor, this.candidates);
        if (match) {
          this.finish({ mode: 'verify', matched: true, userId: match.userId });
          return;
        }
        if (++mismatches >= MAX_MISMATCHES) throw new BiometricError('failed', 'This face does not match. Use your password instead.');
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
