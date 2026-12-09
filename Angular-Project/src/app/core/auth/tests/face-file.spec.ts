// The local face file: export, import for the same account only, and refusal of anything else. No camera involved.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  configurable: true,
});
const { biometricStore } = await import('../biometric-store');

const sample = () => ({ descriptors: [Array.from({ length: 128 }, (_, i) => i / 128)], createdAt: '2027-01-01T00:00:00.000Z' });

test('no face saved: nothing to export', () => {
  mem.clear();
  assert.equal(biometricStore.exportFace('uid-1'), null);
});

test('export then import restores the face for the same account', () => {
  mem.clear();
  biometricStore.setFace('uid-1', sample());
  const text = biometricStore.exportFace('uid-1')!;
  biometricStore.setFace('uid-1', null);
  assert.equal(biometricStore.getFace('uid-1'), null);
  biometricStore.importFace('uid-1', text);
  assert.deepEqual(biometricStore.getFace('uid-1'), sample());
});

test('a face file never imports into another account, and bad files are refused', () => {
  mem.clear();
  biometricStore.setFace('uid-1', sample());
  const text = biometricStore.exportFace('uid-1')!;
  assert.throws(() => biometricStore.importFace('uid-2', text), /different account/);
  assert.equal(biometricStore.getFace('uid-2'), null);
  for (const bad of ['not json', '{}', JSON.stringify({ kind: 'smartevent-face-local', version: 1, firebaseUid: 'uid-1', face: { descriptors: [[1, 2]], createdAt: 'x' } })]) {
    assert.throws(() => biometricStore.importFace('uid-1', bad), /not a valid face file/);
  }
});
