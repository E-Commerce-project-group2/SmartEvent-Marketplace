/**
 * On-device storage for biometric quick sign-in (BIO-02, BIO-03).
 * Everything stays in this browser's localStorage. NOTHING here is ever sent to MockAPI or Firebase:
 * no fingerprint data exists in the app at all (the device keeps it), and for Face ID only a numeric
 * descriptor (128 numbers, not a photo) is kept on this device.
 */
export interface PasskeyEnrollment {
  credentialId: string; // base64url
  publicKey: string; // base64url SPKI
  algorithm: number; // COSE: -7 (ES256) or -257 (RS256)
  createdAt: string;
}

export interface FaceEnrollment {
  descriptors: number[][]; // 3 samples of 128 numbers
  createdAt: string;
}

export interface DeviceEnrollment {
  passkey?: PasskeyEnrollment;
  face?: FaceEnrollment;
}

/** The account whose session is locked on this device and can be unlocked with a biometric. */
export interface LockRecord {
  userId: string;
  firebaseUid: string;
  email: string;
  name: string;
  at: string;
}

const ENROLL_KEY = 'se.biometrics.v1';
const LOCK_KEY = 'se.lock.v1';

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
    // ask the browser not to evict this site's storage when disk space is low
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    throw new Error('This browser blocks local storage, so biometric sign-in cannot be saved.');
  }
}

export const biometricStore = {
  all(): Record<string, DeviceEnrollment> {
    return read<Record<string, DeviceEnrollment>>(ENROLL_KEY) ?? {};
  },
  get(userId: string): DeviceEnrollment {
    return this.all()[userId] ?? {};
  },
  set(userId: string, value: DeviceEnrollment): void {
    const all = this.all();
    if (!value.passkey && !value.face) delete all[userId];
    else all[userId] = value;
    write(ENROLL_KEY, all);
  },
  /** Every face enrolled on this device, so the login page can find out who is looking at the camera. */
  faceCandidates(): { userId: string; enrollment: FaceEnrollment }[] {
    return Object.entries(this.all())
      .filter(([, e]) => !!e.face)
      .map(([userId, e]) => ({ userId, enrollment: e.face as FaceEnrollment }));
  },
  getLock(): LockRecord | null {
    return read<LockRecord>(LOCK_KEY);
  },
  setLock(lock: LockRecord): void {
    write(LOCK_KEY, lock);
  },
  clearLock(): void {
    try {
      localStorage.removeItem(LOCK_KEY);
    } catch {
      /* nothing to clear */
    }
  },
};

/** File format of the face backup (BIO-04). Only faces: a fingerprint key belongs to one device and cannot be moved. */
export interface FaceBackupFile {
  app: 'smartevent-face-backup';
  version: 1;
  exportedAt: string;
  faces: Record<string, FaceEnrollment>; // users.id -> samples
}

export function buildFaceBackup(): FaceBackupFile {
  const faces: Record<string, FaceEnrollment> = {};
  for (const c of biometricStore.faceCandidates()) faces[c.userId] = c.enrollment;
  return { app: 'smartevent-face-backup', version: 1, exportedAt: new Date().toISOString(), faces };
}

/** Downloads every face on this device as a JSON file. Returns false when there is nothing to save. */
export function downloadFaceBackup(): boolean {
  const backup = buildFaceBackup();
  if (!Object.keys(backup.faces).length) return false;
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'smartevent-faces-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

const isDescriptor = (d: unknown): d is number[] => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n));

/** Validates a backup file and merges its faces into this device. Returns how many faces were restored. */
export function restoreFaceBackup(text: string): number {
  let data: Partial<FaceBackupFile>;
  try {
    data = JSON.parse(text) as Partial<FaceBackupFile>;
  } catch {
    throw new Error('This is not a valid backup file.');
  }
  if (data.app !== 'smartevent-face-backup' || data.version !== 1 || typeof data.faces !== 'object' || data.faces === null) {
    throw new Error('This file is not a SmartEvent face backup.');
  }
  let count = 0;
  for (const [userId, e] of Object.entries(data.faces)) {
    const descriptors = (e as FaceEnrollment | undefined)?.descriptors;
    if (!userId || !Array.isArray(descriptors) || !descriptors.length || !descriptors.every(isDescriptor)) {
      throw new Error('The backup file is damaged.');
    }
    biometricStore.set(userId, { ...biometricStore.get(userId), face: { descriptors, createdAt: (e as FaceEnrollment).createdAt || new Date().toISOString() } });
    count++;
  }
  return count;
}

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
