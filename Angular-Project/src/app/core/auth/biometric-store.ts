/**
 * Small device-local records for quick sign-in. Never add passwords, tokens or images here.
 * - Fingerprint: only the passkey's id and PUBLIC key; the device checks the finger itself.
 * - Face: numeric descriptors (no photo) from the camera. They are personal data and stay in this browser only.
 */
export type BiometricMethod = 'face' | 'fingerprint';

/**
 * Face ID with the browser camera (@vladmandic/face-api) is ON by the owner's choice (Tareq, BIO-03). The team still has
 * to approve it (TASKS.md). Its limits, which the screens and docs/BIOMETRICS-DECISION.md state:
 * - NO liveness check: a photo or video of the person can pass.
 * - Only numeric face descriptors are kept (localStorage and a JSON file the person saves on their own computer), never a
 *   picture, and never in MockAPI or the project.
 * - It only unlocks the Firebase session already saved in this browser (a convenience lock checked by the page alone, not
 *   server-side security). The password always works.
 * Set to false to switch it off again: nothing new is stored, the camera never opens, old data can still be removed.
 */
export const FACE_SIGN_IN_ENABLED: boolean = true;

export interface DeviceEnrollment {
  credentialId: string; // base64url
  publicKey: string; // base64url SPKI
  algorithm: number; // COSE: -7 (ES256) or -257 (RS256)
  createdAt: string;
  /** Written by an earlier version that used one passkey for both cards. */
  methods?: BiometricMethod[];
}

export interface FaceEnrollment {
  descriptors: number[][]; // samples of 128 numbers
  createdAt: string;
}

/** The account whose session is locked on this device and can be unlocked with the device passkey. */
export interface LockRecord {
  firebaseUid: string;
  email: string;
  name: string;
  at: string;
}

const ENROLL_KEY = 'se.biometrics.v2'; // by Firebase UID
const LEGACY_KEY = 'se.biometrics.v1'; // by users.id
const FACE_KEY = 'se.face.v1'; // by Firebase UID
const LOCK_KEY = 'se.lock.v1';
const PENDING_KEY = 'se.enroll.v1'; // Firebase UID that still has to finish the enrollment step

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // storage blocked or corrupt: behave as "nothing enrolled"
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('This browser blocks local storage, so quick sign-in cannot be saved.');
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

/** Moves the locked account's old records to its Firebase UID, then deletes the old key. */
function migrateLegacy(): void {
  const old = read<Record<string, { passkey?: DeviceEnrollment; face?: FaceEnrollment }>>(LEGACY_KEY);
  if (!old) return;
  const lock = read<LockRecord & { userId?: string }>(LOCK_KEY);
  const mine = lock?.userId ? old[lock.userId] : undefined;
  try {
    if (lock && mine?.passkey) write(ENROLL_KEY, { [lock.firebaseUid]: mine.passkey });
    if (lock && mine?.face) write(FACE_KEY, { [lock.firebaseUid]: mine.face });
  } finally {
    remove(LEGACY_KEY);
  }
}
migrateLegacy();

function put<T>(key: string, uid: string, value: T | null): void {
  const records = read<Record<string, T>>(key) ?? {};
  if (value) records[uid] = value;
  else delete records[uid];
  write(key, records);
}

/** The file a person saves on their own device. It holds personal data: keep it out of git, MockAPI and chat. */
export interface FaceBackupFile {
  kind: 'smartevent-face-local';
  version: 1;
  firebaseUid: string; // the file only imports into this same account
  face: FaceEnrollment;
}

/** True only for a list of 128-number samples (what the camera step produces). */
export function isValidFaceEnrollment(v: unknown): v is FaceEnrollment {
  const f = v as Partial<FaceEnrollment> | null;
  return (
    !!f && typeof f.createdAt === 'string' && Array.isArray(f.descriptors) && f.descriptors.length > 0 && f.descriptors.length <= 20 &&
    f.descriptors.every((d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n)))
  );
}

export const biometricStore = {
  /** Text of the local backup file for this account, or null when no face is saved. */
  exportFace(uid: string): string | null {
    const face = read<Record<string, FaceEnrollment>>(FACE_KEY)?.[uid];
    if (!face) return null;
    const file: FaceBackupFile = { kind: 'smartevent-face-local', version: 1, firebaseUid: uid, face };
    return JSON.stringify(file, null, 2);
  },
  /** Loads a backup file back for the SAME account. Anything else is refused. */
  importFace(uid: string, text: string): void {
    let file: Partial<FaceBackupFile> | null = null;
    try {
      file = JSON.parse(text) as Partial<FaceBackupFile>;
    } catch {
      /* handled below */
    }
    if (!file || file.kind !== 'smartevent-face-local' || file.version !== 1 || !isValidFaceEnrollment(file.face)) {
      throw new Error('This is not a valid face file.');
    }
    if (file.firebaseUid !== uid) throw new Error('This face file belongs to a different account.');
    put(FACE_KEY, uid, file.face);
  },
  /** The fingerprint passkey of this account on this device. */
  get(uid: string): DeviceEnrollment | null {
    const saved = read<Record<string, DeviceEnrollment>>(ENROLL_KEY)?.[uid];
    return saved && (saved.methods?.includes('fingerprint') ?? true) ? saved : null;
  },
  set: (uid: string, value: DeviceEnrollment | null): void => put(ENROLL_KEY, uid, value),
  getFace: (uid: string): FaceEnrollment | null => read<Record<string, FaceEnrollment>>(FACE_KEY)?.[uid] ?? null,
  setFace: (uid: string, value: FaceEnrollment | null): void => put(FACE_KEY, uid, value),
  getLock: (): LockRecord | null => read<LockRecord>(LOCK_KEY),
  setLock: (lock: LockRecord): void => write(LOCK_KEY, lock),
  clearLock: (): void => remove(LOCK_KEY),
  pendingEnrollment: (): string | null => read<string>(PENDING_KEY),
  requireEnrollment(uid: string): void {
    try {
      write(PENDING_KEY, uid);
    } catch {
      /* storage blocked: nothing could be enrolled either */
    }
  },
  finishEnrollment: (): void => remove(PENDING_KEY),
};

export const toB64Url = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const fromB64Url = (text: string): Uint8Array => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
