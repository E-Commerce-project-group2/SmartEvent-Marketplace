import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { FaceService } from '../../../core/biometrics/face.service';
import type { FaceEnrollment } from '../../../core/biometrics/biometric-store';
import { BiometricError } from '../../../core/biometrics/webauthn.service';

export type FaceCaptureResult =
  | { mode: 'enroll'; descriptors: number[][] }
  | { mode: 'verify'; matched: true; userId: string };

const PER_STAGE = 3; // samples kept in each head position
const ENROLL_TIMEOUT_MS = 60000;
const STAGES: { label: string; ask: string; ok: (yaw: number) => boolean }[] = [
  { label: 'Look straight', ask: 'Look straight at the camera', ok: (y) => Math.abs(y) < 0.1 },
  { label: 'Turn right', ask: 'Now slowly turn your head to the right', ok: (y) => y > 0.12 },
  { label: 'Turn left', ask: 'Now slowly turn your head to the left', ok: (y) => y < -0.12 },
];
const TIMEOUT_MS = 25000;
const MAX_MISMATCHES = 15;

/**
 * Camera panel for Face ID. mode "enroll" guides the head (straight, right, left) and keeps 3 samples of each; mode "verify" compares with `enrolled`.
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
      <ul class="steps" *ngIf="checklist().length">
        <li *ngFor="let c of checklist()" [class.done]="c.done">{{ c.done ? '✓' : '○' }} {{ c.label }}</li>
      </ul>
      <p class="msg" role="status" aria-live="polite">{{ message() }}</p>
      <label class="voice" *ngIf="mode === 'enroll'"><input type="checkbox" [checked]="voice()" (change)="voice.set($any($event.target).checked)" /> Voice guidance</label>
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
      .steps { display: flex; gap: 8px; justify-content: center; list-style: none; padding: 0; margin: 12px 0 0; flex-wrap: wrap; }
      .steps li { padding: 4px 10px; border: 1px solid #d1d5db; border-radius: 99px; font-size: 13px; color: #6b7280; }
      .steps li.done { color: #166534; background: #dcfce7; border-color: #86efac; }
      .voice { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; color: #6b7280; margin-bottom: 8px; }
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
  readonly checklist = signal<{ label: string; done: boolean }[]>([]);
  readonly voice = signal(true);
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
    const options = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
    const started = Date.now();
    const limit = this.mode === 'enroll' ? ENROLL_TIMEOUT_MS : TIMEOUT_MS;
    let mismatches = 0;
    const samples: number[][] = [];
    let stage = 0;
    let inStage = 0;
    let lastSample = 0;

    if (this.mode === 'enroll') {
      this.zone.run(() => this.checklist.set(STAGES.map((st) => ({ label: st.label, done: false }))));
      this.say('capture', STAGES[0].ask);
      this.speak(STAGES[0].ask);
    } else {
      this.say('capture', 'Look at the camera…');
    }

    while (id === this.run) {
      if (Date.now() - started > limit) throw new BiometricError('failed', 'We could not see your face clearly. Try again with better light.');
      const det = await api.detectSingleFace(video, options).withFaceLandmarks(true).withFaceDescriptor();
      if (id !== this.run) return;
      if (!det) {
        this.say('capture', 'No face found. Look at the camera with good light.');
        await new Promise((r) => setTimeout(r, 0));
        continue;
      }
      const descriptor = Array.from(det.descriptor);

      if (this.mode === 'verify') {
        const match = this.face.bestMatch(descriptor, this.candidates);
        if (match) {
          this.finish({ mode: 'verify', matched: true, userId: match.userId });
          return;
        }
        if (++mismatches >= MAX_MISMATCHES) throw new BiometricError('failed', 'This face does not match. Use your password instead.');
        continue;
      }

      // enrolment: guided head positions, a few samples in each
      const current = STAGES[stage];
      if (!current.ok(this.yaw(det.landmarks.positions))) {
        this.say('capture', current.ask);
        continue;
      }
      if (Date.now() - lastSample < 300) continue;
      lastSample = Date.now();
      samples.push(descriptor);
      inStage++;
      this.say('capture', current.ask + '  ' + inStage + '/' + PER_STAGE);
      if (inStage >= PER_STAGE) {
        const done = stage;
        this.zone.run(() => this.checklist.update((list) => list.map((c, i) => (i === done ? { ...c, done: true } : c))));
        stage++;
        inStage = 0;
        if (stage >= STAGES.length) {
          this.finish({ mode: 'enroll', descriptors: samples });
          return;
        }
        this.say('capture', STAGES[stage].ask);
        this.speak(STAGES[stage].ask);
        lastSample = Date.now() + 500; // short pause so the new position is held, not the old one
      }
    }
  }

  /** Head turn from the landmarks, as the user sees it in the mirrored preview: + = turned to the user's right. */
  private yaw(p: { x: number; y: number }[]): number {
    const nose = p[30];
    const left = p[0];
    const right = p[16];
    return -((nose.x - (left.x + right.x) / 2) / (right.x - left.x));
  }

  private speak(text: string): void {
    if (!this.voice() || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/^Now /, ''));
      u.lang = 'en-US';
      speechSynthesis.speak(u);
    } catch {
      /* voice is optional */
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
