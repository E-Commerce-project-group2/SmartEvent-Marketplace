# Face ID (browser camera) – full implementation handoff

This document describes, end to end, how Face ID works in the SmartEvent Marketplace Angular app, so it can be rebuilt
in another project (by a person or by an AI coding tool). It includes the design, every rule, the data formats, the
numbers that were tuned, and the complete source of the key files.

> **Tip for the AI tool:** read the whole document first. Section 12 is a ready-made prompt.

---

## 1. What the feature does (in one paragraph)

The user signs in normally once (email + password, Firebase Authentication). In **My Profile** (or right after
registration) they press **Set up Face ID**: they confirm their password, the browser camera opens, and they are guided
through 3 head positions (straight, right, left). The app keeps **only 9 numeric face descriptors** (128 numbers each),
**never a picture**, in `localStorage` and in a JSON file saved on their own computer. From then on, **Logout only
"locks" the session** on that device instead of signing out. On the login page a **Face ID** button opens the camera,
compares the face with the saved descriptors of the locked account, and if it matches for 3 seconds, the session is
unlocked (Firebase token refreshed, account status / role re-checked). The password always works as a fallback.

## 2. Honest limits (must be shown on screen and in docs)

- **No liveness check.** A photo or video of the person can pass. It is a convenience feature.
- **Not server-side security.** It is checked by the page only; the Firebase session stays in the browser while
  "locked", so someone with developer tools on that browser profile can bypass it.
- It **never signs in on a new device** or after a full sign out: it only unlocks a session already saved in this
  browser. First login on any device is always email + password.
- The password **always** works. Face ID is optional and can be skipped.
- Needs **https or `localhost`** (camera access requires a secure context).
- Face descriptors are personal biometric data: they are kept **only on the user's device** (localStorage + a local
  file). **Never** send them to a backend / MockAPI / database, never commit them (`*.face.json` in `.gitignore`).

## 3. Tech stack and dependencies

| Item | Value |
| --- | --- |
| Framework | Angular 18 (standalone components, signals) – any framework works, the logic is plain TypeScript |
| Face library | `@vladmandic/face-api` **1.7.15** (`npm i @vladmandic/face-api@1.7.15`) – runs on TensorFlow.js in the browser |
| Auth | Firebase Authentication (email/password). Any auth that keeps a session in the browser works |
| Browser APIs | `navigator.mediaDevices.getUserMedia`, `localStorage`, `indexedDB` (only to remember the file handle), `showSaveFilePicker` (Chrome/Edge, optional), `speechSynthesis` (optional voice guidance) |

### Model files (about 6.5 MB)

Copy these 6 files from `node_modules/@vladmandic/face-api/model/` into the public/static folder so they are served at
`<base-url>/models/face/`:

```
tiny_face_detector_model-weights_manifest.json
tiny_face_detector_model.bin
face_landmark_68_tiny_model-weights_manifest.json
face_landmark_68_tiny_model.bin
face_recognition_model-weights_manifest.json
face_recognition_model.bin
```

In Angular they live in `public/models/face/` and `angular.json` has `"assets": [{ "glob": "**/*", "input": "public" }]`.
The library is **lazy-loaded** (`await import('@vladmandic/face-api')`) so it does not slow down the first page load.

## 4. Architecture (files)

| Layer | File (in this project) | Responsibility |
| --- | --- | --- |
| Storage | `src/app/core/auth/biometric-store.ts` | Read/write `localStorage` records, the on/off switch, export/import of the face file, validation |
| Face engine | `src/app/core/auth/face.service.ts` | Load library + models, open/close camera, distance and best-match maths |
| Camera UI | `src/app/shared/ui/face-capture/face-capture.component.ts` | Modal with the video; `enroll` mode (guided head turns, 9 samples) and `verify` mode (3-second match) |
| Facade | `src/app/core/auth/biometric.service.ts` | `saveFace`, `autoSaveFaceFile`, `downloadFaceFile`, `loadFaceFile`, `remove`, `canSignIn`, `faceCandidates`, `signInWithFace` + rules (active account, password confirmed in the last 5 min) |
| Session | `src/app/core/auth/auth.service.ts` | `lock()`, `unlock()`, `signOut(full)`, `recentlyConfirmed()` |
| Settings UI | `src/app/shared/ui/biometric-settings/` | Face ID card: Set up, Remove, Save to file, Load from file, password confirmation |
| Login UI | `src/app/features/public/auth/pages/login/` | Face ID button, opens the camera in `verify` mode |

## 5. Data formats

### localStorage keys

| Key | Content |
| --- | --- |
| `se.face.v1` | Object keyed by Firebase UID: `{ [uid]: { descriptors: number[9][128], createdAt: ISOString } }` |
| `se.lock.v1` | `{ firebaseUid, email, name, at }` while the session is locked on this device |
| `se.enroll.v1` | Firebase UID that still has to see the optional enrolment step after registration |

### Face file saved on the user's computer (`smartevent-face-local.face.json`)

```json
{
  "kind": "smartevent-face-local",
  "version": 1,
  "firebaseUid": "<uid of the account>",
  "face": { "descriptors": [[0.01, -0.12, "... 128 numbers ..."], "... 9 samples ..."], "createdAt": "2026-12-09T19:00:00.000Z" }
}
```

Import rules: `kind` and `version` must match, 1–20 descriptors, each exactly 128 finite numbers, file ≤ 200 KB, and
**`firebaseUid` must equal the signed-in account** (a file from another account is refused).

## 6. Tuned numbers

| Constant | Value | Meaning |
| --- | --- | --- |
| `FACE_MATCH_DISTANCE` | `0.5` | Euclidean distance; ≤ 0.5 = same person (library default 0.6, 0.5 is stricter) |
| Detector | `TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })` | Per-frame detection |
| `PER_STAGE` | `3` | Samples kept in each head position (3 positions → 9 samples) |
| Stage yaw tests | straight `|yaw| < 0.1`, right `yaw > 0.12`, left `yaw < -0.12` | Head turn from landmarks (nose vs jaw ends) |
| Sample spacing | 300 ms, +500 ms pause after a stage change | So samples are not identical frames |
| `ENROLL_TIMEOUT_MS` | `60000` | Enrolment gives up after 60 s |
| `TIMEOUT_MS` | `25000` | Login scan gives up after 25 s |
| `VERIFY_MS` / `VERIFY_MIN_FRAMES` | `3000` / `5` | At login the face must match continuously for 3 s and at least 5 frames; one non-matching frame restarts it |
| `MAX_MISMATCHES` | `15` | After 15 non-matching frames: "This face does not match. Use your password instead." |
| Camera | `{ facingMode: 'user', width: 640, height: 480 }`, preview mirrored with `transform: scaleX(-1)` | |

## 7. Flows

### 7.1 Enrolment (My Profile or the step after registration)

1. Check support: `window.isSecureContext && navigator.mediaDevices?.getUserMedia` and the on/off switch.
2. User presses **Set up**. If the password was not confirmed in the last 5 minutes, show a password field and
   re-authenticate (Firebase `reauthenticateWithCredential`), then set `passwordAt = Date.now()`.
3. Account must be `active` (not suspended / pending / rejected), otherwise refuse.
4. Open the camera modal in `enroll` mode → guided straight / right / left, 3 samples each (optional voice guidance).
5. `saveFace(descriptors)` writes `{ descriptors, createdAt }` under the UID in `se.face.v1`.
6. `autoSaveFaceFile()`: Chrome/Edge → `showSaveFilePicker` once (handle remembered in IndexedDB `se-face-file`),
   later saves overwrite silently; other browsers → normal download. Cancelling the dialog = "not saved" message.
7. Success message: "Face ID is on … After you log out on this device, use Face ID on the login page."

### 7.2 Logout = lock

`signOut(full = false)`: if the user has a saved face (and the switch is on) → `lock()`: write `se.lock.v1`, clear the
in-app user, **keep the Firebase session**. `signOut(true)` (**Sign out completely**) really signs out and clears the
lock. On app start, if a lock exists and the Firebase user has the same UID, the app stays "signed out" until unlock;
if the Firebase session is gone, the lock is deleted.

### 7.3 Login with Face ID

1. Show the **Face ID** button only if the camera is supported **and** there is a lock **and** that locked UID has a
   saved face. On page load call `face.preload()` so models load in the background.
2. Candidates = **only the locked account** (`faceCandidates()`), never all faces on the device.
3. Camera modal in `verify` mode → when it matches for 3 s, emit `{ matched: true, userId }`.
4. `signInWithFace(uid)` checks `uid === lockedAccount.firebaseUid`, then `auth.unlock()`:
   - Lock exists and `auth.currentUser.uid` equals it, else "session expired, use your password".
   - `getIdToken(true)` – Firebase must still accept the session (disabled/revoked user → drop session).
   - Clear the lock, load the profile through **the same path as a password login** (account status, company
     approval, role re-checked), record an access-log entry with method `unlock`, redirect by role.
5. Any error → message + **password form always visible**. A wrong password does not remove the lock.

### 7.4 Load from file / Remove

- **Load from file**: password confirmed first, file validated (section 5), stored for the same UID only.
- **Remove**: deletes the face from `localStorage` (no password needed: it only deletes data). It does **not** delete
  the file on disk – tell the user to delete it by hand. With no face and no passkey, the next Logout is a full sign out.

## 8. Complete source – `face.service.ts`

```ts
import { Injectable } from '@angular/core';
import type { FaceEnrollment } from './biometric-store';
import { BiometricError } from './webauthn.service'; // tiny Error subclass: new BiometricError(code, message)

type FaceApi = typeof import('@vladmandic/face-api');

/** Two descriptors closer than this are the same person (library default 0.6; 0.5 is stricter). */
export const FACE_MATCH_DISTANCE = 0.5;

@Injectable({ providedIn: 'root' })
export class FaceService {
  private api: Promise<FaceApi> | null = null;

  isCameraSupported(): boolean {
    return window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
  }

  /** Loads the library and models once (about 7 MB, only when a face feature is used). */
  load(): Promise<FaceApi> {
    this.api ??= (async () => {
      const faceapi = await import('@vladmandic/face-api');
      const tf = faceapi.tf as unknown as { setBackend(name: string): Promise<boolean>; ready(): Promise<void> };
      await tf.setBackend('webgl').catch(() => tf.setBackend('cpu'));
      await tf.ready();
      const base = new URL('models/face', document.baseURI).href;
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(base),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(base),
        faceapi.nets.faceRecognitionNet.loadFromUri(base),
      ]);
      // warm up: the first run compiles the GPU programs, which would make the first real scan slow
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 160;
        await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 224 })).withFaceLandmarks(true);
        await faceapi.computeFaceDescriptor(c);
      } catch { /* warm up only */ }
      return faceapi;
    })().catch(() => {
      this.api = null; // allow a retry
      throw new BiometricError('failed', 'Could not load the face recognition models. Check your connection and try again.');
    });
    return this.api;
  }

  preload(): void {
    this.load().catch(() => undefined);
  }

  async openCamera(video: HTMLVideoElement): Promise<MediaStream> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      video.srcObject = stream;
      await video.play();
      return stream;
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'NotAllowedError') throw new BiometricError('cancelled', 'Camera access was blocked. Allow the camera in your browser to use Face ID.');
      if (name === 'NotFoundError') throw new BiometricError('unsupported', 'No camera was found on this device.');
      throw new BiometricError('failed', 'Could not start the camera.');
    }
  }

  closeCamera(stream: MediaStream | null): void {
    stream?.getTracks().forEach((t) => t.stop());
  }

  distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
    return Math.sqrt(sum);
  }

  bestDistance(descriptor: ArrayLike<number>, enrolled: FaceEnrollment): number {
    return Math.min(...enrolled.descriptors.map((d) => this.distance(descriptor, d)));
  }

  bestMatch(descriptor: ArrayLike<number>, candidates: { userId: string; enrollment: FaceEnrollment }[]): { userId: string; distance: number } | null {
    let best: { userId: string; distance: number } | null = null;
    for (const c of candidates) {
      const distance = this.bestDistance(descriptor, c.enrollment);
      if (!best || distance < best.distance) best = { userId: c.userId, distance };
    }
    return best && best.distance <= FACE_MATCH_DISTANCE ? best : null;
  }
}
```

`BiometricError` is just:

```ts
export class BiometricError extends Error {
  constructor(public readonly code: 'unsupported' | 'cancelled' | 'failed' | 'not-enrolled', message: string) { super(message); }
}
```

## 9. Complete source – camera component logic (`face-capture.component.ts`)

The template is a modal with: a round mirrored `<video playsinline muted>`, a scanning line animation, a checklist of the
3 head positions, a progress bar (verify mode), a live status message (`aria-live="polite"`), an error line with
**Retry**, a **Cancel** button, a "voice guidance" checkbox (enroll mode) and the note "The camera picture stays in this
browser". The project uses its own `<app-modal>` and translation pipes (`t`, `tr`) – replace with your own.

```ts
export type FaceCaptureResult =
  | { mode: 'enroll'; descriptors: number[][] }
  | { mode: 'verify'; matched: true; userId: string };

const PER_STAGE = 3;
const ENROLL_TIMEOUT_MS = 60000;
const STAGES = [
  { label: 'Look straight', ask: 'Look straight at the camera', ok: (y: number) => Math.abs(y) < 0.1 },
  { label: 'Turn right', ask: 'Now slowly turn your head to the right', ok: (y: number) => y > 0.12 },
  { label: 'Turn left', ask: 'Now slowly turn your head to the left', ok: (y: number) => y < -0.12 },
];
const TIMEOUT_MS = 25000;
const MAX_MISMATCHES = 15;
const VERIFY_MS = 3000;
const VERIFY_MIN_FRAMES = 5;

export class FaceCaptureComponent implements OnInit, OnDestroy {
  private readonly face = inject(FaceService);
  private readonly zone = inject(NgZone);

  @Input() mode: 'enroll' | 'verify' = 'verify';
  @Input() candidates: { userId: string; enrollment: FaceEnrollment }[] = [];
  @Output() readonly done = new EventEmitter<FaceCaptureResult>();
  @Output() readonly cancelled = new EventEmitter<void>();
  @Output() readonly failed = new EventEmitter<void>();
  @ViewChild('video', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;

  readonly checklist = signal<{ label: string; done: boolean }[]>([]);
  readonly voice = signal(true);
  readonly phase = signal<'loading' | 'capture' | 'done'>('loading');
  readonly message = signal('Starting the camera…');
  readonly error = signal('');
  readonly progress = signal(0);

  private stream: MediaStream | null = null;
  private run = 0; // bumped on retry / cancel / destroy so an old loop stops

  ngOnInit(): void { void this.start(); }
  ngOnDestroy(): void { this.run++; this.face.closeCamera(this.stream); }
  retry(): void { void this.start(); }
  cancel(): void { this.run++; this.face.closeCamera(this.stream); this.cancelled.emit(); }

  private async start(): Promise<void> {
    const id = ++this.run;
    this.error.set(''); this.progress.set(0); this.phase.set('loading'); this.message.set('Starting the camera…');
    if (this.mode === 'verify' && !this.candidates.length) { this.error.set('Face ID is not set up on this device.'); return; }
    try {
      this.face.closeCamera(this.stream);
      const lib = this.face.load(); // camera and models start together
      lib.catch(() => undefined);
      this.stream = await this.face.openCamera(this.videoRef.nativeElement);
      this.message.set('Loading face recognition…');
      const api = await lib;
      if (id !== this.run) return;
      await this.zone.runOutsideAngular(() => this.loop(api, id)); // no change detection every frame
    } catch (err) {
      if (id !== this.run) return;
      this.error.set(err instanceof BiometricError ? err.message : 'Face ID failed. Please try again.');
      this.failed.emit();
      this.face.closeCamera(this.stream);
    }
  }

  private say(phase: 'capture' | 'done', text: string): void {
    if (this.phase() === phase && this.message() === text) return;
    this.zone.run(() => { this.phase.set(phase); this.message.set(text); });
  }

  private async loop(api: typeof import('@vladmandic/face-api'), id: number): Promise<void> {
    const video = this.videoRef.nativeElement;
    const options = new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 });
    const started = Date.now();
    const limit = this.mode === 'enroll' ? ENROLL_TIMEOUT_MS : TIMEOUT_MS;
    let mismatches = 0, matchStart = 0, matchFrames = 0;
    const samples: number[][] = [];
    let stage = 0, inStage = 0, lastSample = 0;

    if (this.mode === 'enroll') {
      this.zone.run(() => this.checklist.set(STAGES.map((s) => ({ label: s.label, done: false }))));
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
        matchFrames = 0; // one non-matching frame restarts the check
        this.setProgress(0);
        this.say('capture', 'Look at the camera…');
        if (++mismatches >= MAX_MISMATCHES) throw new BiometricError('failed', 'This face does not match. Use your password instead.');
        continue;
      }

      // enrolment: guided head positions, a few samples in each
      const current = STAGES[stage];
      if (!current.ok(this.yaw(det.landmarks.positions))) { this.say('capture', current.ask); continue; }
      if (Date.now() - lastSample < 300) continue;
      lastSample = Date.now();
      samples.push(descriptor);
      inStage++;
      this.say('capture', current.ask + '  ' + inStage + '/' + PER_STAGE);
      if (inStage >= PER_STAGE) {
        const done = stage;
        this.zone.run(() => this.checklist.update((l) => l.map((c, i) => (i === done ? { ...c, done: true } : c))));
        stage++; inStage = 0;
        if (stage >= STAGES.length) { this.finish({ mode: 'enroll', descriptors: samples }); return; }
        this.say('capture', STAGES[stage].ask);
        this.speak(STAGES[stage].ask);
        lastSample = Date.now() + 500; // short pause so the new position is held
      }
    }
  }

  private setProgress(v: number): void {
    if (this.progress() !== v) this.zone.run(() => this.progress.set(v));
  }

  /** Head turn from the 68 landmarks, as seen in the mirrored preview: + = turned to the user's right. */
  private yaw(p: { x: number; y: number }[]): number {
    const nose = p[30], left = p[0], right = p[16];
    return -((nose.x - (left.x + right.x) / 2) / (right.x - left.x));
  }

  private speak(text: string): void {
    if (!this.voice() || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/^Now /, ''));
      u.lang = 'en-US';
      speechSynthesis.speak(u);
    } catch { /* voice is optional */ }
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
```

## 10. Complete source – storage (face parts of `biometric-store.ts`)

```ts
/** Set to false to switch Face ID off: nothing new is stored, the camera never opens, old data can still be removed. */
export const FACE_SIGN_IN_ENABLED: boolean = true;

export interface FaceEnrollment { descriptors: number[][]; createdAt: string; }
export interface LockRecord { firebaseUid: string; email: string; name: string; at: string; }

const FACE_KEY = 'se.face.v1';
const LOCK_KEY = 'se.lock.v1';
const PENDING_KEY = 'se.enroll.v1';

function read<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; }
  catch { return null; } // storage blocked or corrupt: behave as "nothing enrolled"
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { throw new Error('This browser blocks local storage, so quick sign-in cannot be saved.'); }
}
function remove(key: string): void { try { localStorage.removeItem(key); } catch { /* nothing */ } }
function put<T>(key: string, uid: string, value: T | null): void {
  const records = read<Record<string, T>>(key) ?? {};
  if (value) records[uid] = value; else delete records[uid];
  write(key, records);
}

export interface FaceBackupFile { kind: 'smartevent-face-local'; version: 1; firebaseUid: string; face: FaceEnrollment; }

export function isValidFaceEnrollment(v: unknown): v is FaceEnrollment {
  const f = v as Partial<FaceEnrollment> | null;
  return !!f && typeof f.createdAt === 'string' && Array.isArray(f.descriptors) &&
    f.descriptors.length > 0 && f.descriptors.length <= 20 &&
    f.descriptors.every((d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n)));
}

export const biometricStore = {
  exportFace(uid: string): string | null {
    const face = read<Record<string, FaceEnrollment>>(FACE_KEY)?.[uid];
    if (!face) return null;
    const file: FaceBackupFile = { kind: 'smartevent-face-local', version: 1, firebaseUid: uid, face };
    return JSON.stringify(file, null, 2);
  },
  importFace(uid: string, text: string): void {
    let file: Partial<FaceBackupFile> | null = null;
    try { file = JSON.parse(text); } catch { /* handled below */ }
    if (!file || file.kind !== 'smartevent-face-local' || file.version !== 1 || !isValidFaceEnrollment(file.face)) throw new Error('This is not a valid face file.');
    if (file.firebaseUid !== uid) throw new Error('This face file belongs to a different account.');
    put(FACE_KEY, uid, file.face);
  },
  getFace: (uid: string): FaceEnrollment | null => read<Record<string, FaceEnrollment>>(FACE_KEY)?.[uid] ?? null,
  setFace: (uid: string, value: FaceEnrollment | null): void => put(FACE_KEY, uid, value),
  getLock: (): LockRecord | null => read<LockRecord>(LOCK_KEY),
  setLock: (lock: LockRecord): void => write(LOCK_KEY, lock),
  clearLock: (): void => remove(LOCK_KEY),
  pendingEnrollment: (): string | null => read<string>(PENDING_KEY),
  requireEnrollment(uid: string): void { try { write(PENDING_KEY, uid); } catch { /* blocked */ } },
  finishEnrollment: (): void => remove(PENDING_KEY),
};
```

## 11. Complete source – facade and session (face parts)

### `biometric.service.ts`

```ts
saveFace(descriptors: number[][]): void {
  if (!FACE_SIGN_IN_ENABLED) throw new BiometricError('unsupported', FACE_DISABLED_REASON);
  this.requireChangeAllowed();
  biometricStore.setFace(this.requireUser().firebaseUid, { descriptors, createdAt: new Date().toISOString() });
  this.changed();
}

/** Chrome/Edge: choose the file once, later saves overwrite it. Others: download. Returns false if the dialog was cancelled. */
async autoSaveFaceFile(): Promise<boolean> {
  const uid = this.requireUser().firebaseUid;
  const text = biometricStore.exportFace(uid);
  if (!text) return false;
  const picker = (window as any).showSaveFilePicker;
  if (picker) {
    try {
      let handle = await handleStore.get(uid); // IndexedDB 'se-face-file', store 'h', key = uid
      if (handle && (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted' &&
          (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') handle = null;
      if (!handle) {
        handle = await picker.call(window, { suggestedName: 'smartevent-face-local.face.json', types: [{ description: 'Face file', accept: { 'application/json': ['.json'] } }] });
        await handleStore.set(uid, handle);
      }
      const out = await handle.createWritable();
      await out.write(text);
      await out.close();
      return true;
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return false;
      // other problem: fall back to a download
    }
  }
  this.downloadFaceFile();
  return true;
}

downloadFaceFile(): void {
  const text = biometricStore.exportFace(this.requireUser().firebaseUid);
  if (!text) throw new BiometricError('not-enrolled', 'No face is saved for this account yet.');
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'smartevent-face-local.face.json';
  link.click();
  URL.revokeObjectURL(url);
}

async loadFaceFile(file: File): Promise<void> {
  if (!FACE_SIGN_IN_ENABLED) throw new BiometricError('unsupported', FACE_DISABLED_REASON);
  this.requireChangeAllowed();
  if (file.size > 200_000) throw new BiometricError('not-enrolled', 'This is not a valid face file.');
  try { biometricStore.importFace(this.requireUser().firebaseUid, await file.text()); }
  catch (err) { throw new BiometricError('not-enrolled', err instanceof Error ? err.message : 'This is not a valid face file.'); }
  this.changed();
}

async remove(method: 'face' | 'fingerprint'): Promise<void> {
  const me = this.requireUser();
  if (method === 'face') biometricStore.setFace(me.firebaseUid, null); // no password needed: it only deletes data
  // ... fingerprint branch omitted
  this.version.update((v) => v + 1);
}

canSignIn(method: 'face'): boolean {
  if (!FACE_SIGN_IN_ENABLED) return false;
  const lock = this.auth.lockedAccount();
  return !!lock && !!biometricStore.getFace(lock.firebaseUid);
}

/** Faces the camera may match at login: ONLY the account whose session is waiting here. */
faceCandidates(): { userId: string; enrollment: FaceEnrollment }[] {
  if (!FACE_SIGN_IN_ENABLED) return [];
  const lock = this.auth.lockedAccount();
  const enrollment = lock ? biometricStore.getFace(lock.firebaseUid) : null;
  return lock && enrollment ? [{ userId: lock.firebaseUid, enrollment }] : [];
}

signInWithFace(matchedUid: string): Promise<AppUser> {
  if (!FACE_SIGN_IN_ENABLED) return Promise.reject(new BiometricError('unsupported', FACE_DISABLED_REASON));
  if (this.auth.lockedAccount()?.firebaseUid !== matchedUid)
    return Promise.reject(new BiometricError('not-enrolled', 'This face has no saved session here. Sign in with your email first.'));
  return this.auth.unlock();
}

/** Turning on / loading needs an active account and a password typed in the last 5 minutes. */
private requireChangeAllowed(): void {
  if (this.auth.effectiveStatus() !== 'active') throw new BiometricError('not-enrolled', 'Device unlock is only available for an active account.');
  if (!this.auth.recentlyConfirmed()) throw new AuthFailure('auth/requires-recent-login', 'Please confirm your password to continue.');
}
```

### `auth.service.ts`

```ts
readonly lockedAccount = signal<LockRecord | null>(biometricStore.getLock());

// in onAuthStateChanged(u):
const lock = biometricStore.getLock();
if (lock) {
  if (u && u.uid === lock.firebaseUid) { this.lockedAccount.set(lock); /* stay signed out in the app */ return; }
  biometricStore.clearLock(); // Firebase session is gone, the lock is meaningless
  this.lockedAccount.set(null);
}

lock(): void {
  const me = this.user(); const fb = this.firebaseUser();
  if (!me || !fb) return;
  const record = { firebaseUid: fb.uid, email: me.email, name: me.name, at: new Date().toISOString() };
  biometricStore.setLock(record);
  this.lockedAccount.set(record);
  this.firebaseUser.set(null); this.companyStatus.set(null); this.user.set(null);
  this.passwordAt = 0;
}

async unlock(): Promise<AppUser> {
  const lock = biometricStore.getLock();
  const fb = this.auth?.currentUser;
  if (!lock || !fb || fb.uid !== lock.firebaseUid) {
    biometricStore.clearLock(); this.lockedAccount.set(null);
    throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
  }
  try { await fb.getIdToken(true); } // Firebase must still accept this session
  catch (err) {
    if ((err as { code?: string })?.code === 'auth/network-request-failed') throw toFailure(err);
    await this.dropSession();
    throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
  }
  biometricStore.clearLock(); this.lockedAccount.set(null);
  const profile = await this.applyIdentity({ uid: fb.uid, email: fb.email, emailVerified: fb.emailVerified }, 'unlock'); // same checks as password login
  if (!profile) throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
  this.recordAccess(profile.id, 'unlock', 'success', '');
  return profile;
}

async signOut(full = false): Promise<void> {
  const me = this.user();
  if (!full && me && FACE_SIGN_IN_ENABLED && biometricStore.getFace(me.firebaseUid)) { this.lock(); return; }
  await this.dropSession(); // real Firebase signOut + clearLock
}

recentlyConfirmed(): boolean { return Date.now() - this.passwordAt < 5 * 60 * 1000; }
// passwordAt = Date.now() after a successful password login or re-authentication.
// A successful password login also clears any lock (the password replaces the locked session).
```

### Login page wiring

```ts
// on init
if (this.bio.canSignIn('face')) this.face.preload();

// Face ID button click
this.faceCandidates = this.bio.faceCandidates();
this.camera.set(true); // shows <app-face-capture mode="verify" [candidates]="faceCandidates" (done)="onFaceMatched($event)" (cancelled)="closeScan()">

async onFaceMatched(result: FaceCaptureResult) {
  this.camera.set(false);
  if (result.mode === 'verify') await this.finish(() => this.bio.signInWithFace(result.userId)); // finish = show errors, redirect by role
}
```

### Settings card (My Profile)

- Status badge "On since <date>" when a face is saved.
- Buttons: **Set up** (disabled if no camera), **Remove**, **Save to file**, **Load from file**
  (`<input type="file" accept=".json,application/json" hidden>`).
- If the password is not recently confirmed: show an inline password field "Confirm your password to turn this on /
  load your face file", re-authenticate, then continue the action.
- Footer text with the limits from section 2.

## 12. Ready-made prompt for the AI tool

> Implement an optional "Face ID" quick unlock in my web app using `@vladmandic/face-api@1.7.15` in the browser, following
> the attached FACE-ID-HANDOFF.md exactly (architecture, data formats, tuned numbers, flows and limits). Rules:
> 1. Store only 128-number face descriptors (9 samples: 3 straight, 3 right, 3 left), never images, and only in
>    localStorage plus a JSON file the user saves locally. Never send them to the backend. Add `*.face.json` to .gitignore.
> 2. Face ID only unlocks a session already saved in this browser ("Logout" becomes "lock" when a face is saved;
>    add a separate "Sign out completely"). It compares only with the locked account. Email + password always works.
> 3. Setting up or loading a face file requires an active account and a password confirmed in the last 5 minutes.
> 4. On unlock, refresh the auth token and re-run the same profile/role/status checks as a normal password login.
> 5. Show on screen that there is no liveness check (a photo can pass) and that this is a convenience lock, not
>    server-side security.
> 6. Lazy-load the library, serve the 3 models (tiny face detector, 68-point tiny landmarks, recognition) from
>    `/models/face/`, run detection outside the framework's change detection, stop the camera on cancel/finish/destroy.
> 7. Add unit tests for: distance/bestMatch threshold, face file validation (wrong kind, wrong uid, bad descriptor length),
>    lock/unlock rules (different uid refused, expired session refused), and "switched off" behaviour.
> Adapt the Angular code in the document to my framework, auth provider and UI components.

## 13. Manual test checklist (needs a real camera)

1. On `http://localhost:<port>`, register a test account, open the Face ID card, confirm the password, press **Set up**,
   allow the camera, follow the three head positions, save the face file.
2. **Logout**, then press **Face ID** on the login page and look at the camera → signed in, redirected by role.
3. Try with another person → refused after a few seconds; the password form still works.
4. In My Profile remove Face ID, then **Load from file** → works again. A file from another account → refused.
5. Lock again, type a wrong password, reload → still locked/signed out.
6. Remove Face ID; the next **Logout** is a full sign out.
7. Block camera permission → clear message, password still works.
8. Suspend the account (admin) while locked → Face ID unlock is refused.

## 14. Status in this project

Implemented and covered by unit tests with fakes; **not yet verified on a real camera**. The decision to keep Face ID on
is the owner's, pending team approval (see `docs/BIOMETRICS-DECISION.md`).
