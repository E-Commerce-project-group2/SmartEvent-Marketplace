import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { FaceService } from '../../../core/auth/face.service';
import type { FaceEnrollment } from '../../../core/auth/biometric-store';
import { BiometricError } from '../../../core/auth/webauthn.service';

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
/** At login the face must keep matching for this long, over several frames, before it counts. */
const VERIFY_MS = 3000;
const VERIFY_MIN_FRAMES = 5;

/**
 * Camera panel for Face ID. mode "enroll" guides the head (straight, right, left) and keeps 3 samples of each; mode "verify" compares with `enrolled`.
 * No liveness check: recognition starts as soon as a face is seen (fast). A photo could fool it, so the password stays the fallback.
 */
@Component({
  selector: 'app-face-capture',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="panel" role="group" aria-label="Face ID">
      <div class="video-wrap" [class.ok]="phase() === 'done'" [class.bad]="error()">
        <video #video playsinline muted aria-label="Camera preview"></video>
        <span class="beam" *ngIf="!error() && phase() !== 'done'"></span>
      </div>
      <ul class="steps" *ngIf="checklist().length">
        <li *ngFor="let c of checklist()" [class.done]="c.done">{{ c.done ? '✓' : '○' }} {{ c.label }}</li>
      </ul>
      <div class="bar" *ngIf="progress() && !error()" role="progressbar" aria-label="Verifying your face" [attr.aria-valuenow]="progress()"><i [style.width.%]="progress()"></i></div>
      <p class="msg" role="status" aria-live="polite">{{ error() ? '' : message() }}</p>
      <p class="err" role="alert" *ngIf="error()">{{ error() }}</p>
      <div class="actions">
        <button type="button" class="main" (click)="retry()" *ngIf="error()">Try again</button>
        <button type="button" (click)="cancel()">Cancel</button>
      </div>
      <label class="voice" *ngIf="mode === 'enroll'"><input type="checkbox" [checked]="voice()" (change)="voice.set($any($event.target).checked)" /> Voice guidance</label>
      <p class="note">The camera picture stays in this browser and is never uploaded or saved.</p>
    </div>
  `,
  styles: [
    `
      .panel { max-width: 340px; margin: 0 auto; text-align: center; font-family: var(--font-ui); }
      .video-wrap { position: relative; width: 232px; height: 232px; margin: var(--space-2) auto 0; border-radius: 50%; border: 3px solid var(--color-gold); padding: 5px; transition: border-color .3s; }
      .video-wrap.ok { border-color: var(--status-confirmed); }
      .video-wrap.bad { border-color: var(--status-error); }
      video { width: 232px; height: 232px; object-fit: cover; border-radius: 50%; background: var(--color-navy); transform: scaleX(-1); }
      .beam { position: absolute; left: 28px; right: 28px; height: 2px; background: var(--color-gold); box-shadow: 0 0 14px 4px rgba(198, 163, 102, .75); animation: sweep 1.8s ease-in-out infinite alternate; }
      @keyframes sweep { from { top: 34px; } to { top: 206px; } }
      .steps { display: flex; flex-wrap: wrap; gap: var(--space-2); justify-content: center; list-style: none; padding: 0; margin: var(--space-3) 0 0; }
      .steps li { padding: 2px var(--space-3); border: 1px solid var(--color-divider); border-radius: 99px; font-size: 12px; color: var(--color-muted); }
      .steps li.done { color: var(--status-confirmed); background: var(--status-confirmed-bg); border-color: var(--status-confirmed); }
      .bar { height: 6px; margin: var(--space-4) auto 0; max-width: 232px; overflow: hidden; background: var(--color-divider); border-radius: 99px; }
      .bar i { display: block; height: 100%; background: var(--color-gold); transition: width .2s linear; }
      .msg { min-height: 20px; margin: var(--space-3) 0; font-weight: 600; font-size: 14px; color: var(--color-navy); }
      .err { margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3); font-size: 13px; color: var(--status-error); background: var(--status-error-bg); border-radius: var(--radius-control); }
      .actions { display: flex; gap: var(--space-2); justify-content: center; }
      button { min-height: 40px; padding: 0 var(--space-5); font: 600 13px/20px var(--font-ui); color: var(--color-navy); background: var(--color-white); border: 1px solid var(--color-navy); border-radius: var(--radius-control); cursor: pointer; }
      button.main { color: var(--color-white); background: var(--color-navy); }
      .voice { display: inline-flex; gap: 6px; align-items: center; margin-top: var(--space-3); font-size: 12px; color: var(--color-muted); }
      .note { margin: var(--space-2) 0 0; font-size: 12px; color: var(--color-muted); }
      @media (prefers-reduced-motion: reduce) { .beam { animation: none; top: 120px; } }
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
  @Output() readonly failed = new EventEmitter<void>();
  @ViewChild('video', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;

  readonly phase = signal<'loading' | 'blink' | 'capture' | 'done'>('loading');
  readonly message = signal('Starting the camera…');
  readonly error = signal('');
  /** 0-100 while a matching face is being confirmed. */
  readonly progress = signal(0);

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
    this.progress.set(0);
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
      this.failed.emit();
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
    let matchStart = 0;
    let matchFrames = 0;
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
        matchFrames = 0;
        this.setProgress(0);
        this.say('capture', 'No face found. Look at the camera with good light.');
        await new Promise((r) => setTimeout(r, 0));
        continue;
      }
      const descriptor = Array.from(det.descriptor);

      if (this.mode === 'verify') {
        const match = this.face.bestMatch(descriptor, this.candidates);
        if (match) {
          if (!matchFrames++) matchStart = Date.now();
          const elapsed = Date.now() - matchStart;
          this.setProgress(Math.min(99, Math.round((elapsed / VERIFY_MS) * 100)));
          this.say('capture', 'Verifying your face… keep looking at the camera');
          if (elapsed >= VERIFY_MS && matchFrames >= VERIFY_MIN_FRAMES) {
            this.setProgress(100);
            this.finish({ mode: 'verify', matched: true, userId: match.userId });
            return;
          }
          await new Promise((r) => setTimeout(r, 80));
          continue;
        }
        matchFrames = 0; // one frame that does not match starts the check again
        this.setProgress(0);
        this.say('capture', 'Look at the camera…');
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

  private setProgress(value: number): void {
    if (this.progress() !== value) this.zone.run(() => this.progress.set(value));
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
