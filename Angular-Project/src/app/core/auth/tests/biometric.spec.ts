// Phase 05: device unlock (passkey) and the switched-off face method. The WebAuthn verifier runs with REAL WebCrypto against a
// test authenticator; the browser, Firebase and the API are fakes. Nothing here proves a real device, sensor or Firebase works.
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  configurable: true,
});
const { biometricStore, toB64Url } = await import('../biometric-store');
const { AuthFailure, AuthService } = await import('../auth.service');
const { BiometricService, DEVICE_HINT_KEYS, FACE_SIGN_IN_ENABLED } = await import('../biometric.service');
const { BiometricError, WebAuthnService, deviceKindOf } = await import('../webauthn.service');
const { FaceService } = await import('../face.service');
const { BiometricSettingsComponent } = await import('../../../shared/ui/biometric-settings/biometric-settings.component');

// ---------- the browser, as a device with a platform authenticator ----------
const ORIGIN = 'http://localhost:4200';
type Mode = 'ok' | 'cancel' | 'badsig' | 'noUV' | 'otherSite' | 'otherChallenge' | 'error';
const device = { mode: 'ok' as Mode, supported: true, secure: true, keys: null as CryptoKeyPair | null };

function setGlobal(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}
function installBrowser(): void {
  const win: Record<string, unknown> = { isSecureContext: device.secure, location: { hostname: 'localhost' } };
  if (device.secure) win['PublicKeyCredential'] = {};
  setGlobal('window', win);
  setGlobal('PublicKeyCredential', { isUserVerifyingPlatformAuthenticatorAvailable: async () => device.supported });
  setGlobal('location', { hostname: 'localhost', origin: ORIGIN });
}
const rawToDer = (raw: Uint8Array): Uint8Array => {
  const int = (b: Uint8Array): number[] => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    const v = Array.from(b.slice(i));
    return v[0] & 0x80 ? [0, ...v] : v;
  };
  const r = int(raw.slice(0, 32));
  const s = int(raw.slice(32));
  return Uint8Array.from([0x30, 4 + r.length + s.length, 0x02, r.length, ...r, 0x02, s.length, ...s]);
};
const sha = async (data: Uint8Array | string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));

async function authenticator(): Promise<void> {
  device.keys ??= (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const keys = device.keys;
  setGlobal('navigator', {
    credentials: {
      create: async () => {
        if (device.mode === 'cancel') throw Object.assign(new Error('x'), { name: 'NotAllowedError' });
        const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey));
        return { rawId: Uint8Array.from([1, 2, 3, 4]).buffer, response: { getPublicKey: () => spki.buffer, getPublicKeyAlgorithm: () => -7 } };
      },
      get: async (o: { publicKey: { challenge: Uint8Array } }) => {
        if (device.mode === 'cancel') throw Object.assign(new Error('x'), { name: 'NotAllowedError' });
        if (device.mode === 'error') throw Object.assign(new Error('x'), { name: 'SecurityError' });
        const challenge = device.mode === 'otherChallenge' ? crypto.getRandomValues(new Uint8Array(32)) : o.publicKey.challenge;
        const clientData = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: toB64Url(challenge), origin: ORIGIN }));
        const authData = new Uint8Array(37);
        authData.set(await sha(device.mode === 'otherSite' ? 'evil.example' : 'localhost'), 0);
        authData[32] = device.mode === 'noUV' ? 0x01 : 0x05; // user present (+ user verified)
        const signed = new Uint8Array([...authData, ...(await sha(clientData))]);
        const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, signed));
        if (device.mode === 'badsig') raw[10] ^= 0xff;
        return { response: { clientDataJSON: clientData.buffer, authenticatorData: authData.buffer, signature: rawToDer(raw).buffer } };
      },
    },
  });
}
async function reset(): Promise<void> {
  mem.clear();
  Object.assign(device, { mode: 'ok', supported: true, secure: true });
  installBrowser();
  await authenticator();
}

// ---------- WebAuthnService (the verifier) ----------
test('webauthn: unsupported without https or a platform authenticator', async () => {
  await reset();
  const w = new WebAuthnService();
  assert.equal(await w.isSupported(), true);
  device.supported = false;
  installBrowser();
  assert.equal(await w.isSupported(), false);
  device.supported = true;
  device.secure = false;
  installBrowser();
  assert.equal(await w.isSupported(), false);
  await assert.rejects(() => w.create('u', 'a@b.c', 'A'), (e: InstanceType<typeof BiometricError>) => e.code === 'unsupported');
});

test('webauthn: enrollment stores only the credential id and PUBLIC key, nothing from the sensor', async () => {
  await reset();
  const key = await new WebAuthnService().create('uid-1', 'a@b.c', 'A');
  assert.deepEqual(Object.keys(key).sort(), ['algorithm', 'createdAt', 'credentialId', 'publicKey']);
  assert.equal(key.algorithm, -7);
});

test('webauthn: a correct signed challenge verifies; cancel, a bad signature and every wrong detail are refused', async () => {
  await reset();
  const w = new WebAuthnService();
  const key = await w.create('uid-1', 'a@b.c', 'A');
  await w.verify(key); // resolves only when the signature, challenge, origin, site and user-verification flag all check out
  const refused = async (mode: Mode, code: string): Promise<void> => {
    device.mode = mode;
    await assert.rejects(() => w.verify(key), (e: InstanceType<typeof BiometricError>) => e instanceof BiometricError && e.code === code, mode);
  };
  await refused('cancel', 'cancelled');
  await refused('badsig', 'failed');
  await refused('noUV', 'failed'); // the device did not verify the person (only "user present")
  await refused('otherSite', 'failed');
  await refused('otherChallenge', 'failed'); // a replayed or different challenge
  await refused('error', 'failed');
  device.mode = 'ok';
  await w.verify(key);
  // a different key (another device's passkey) never verifies
  const other = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const otherSpki = toB64Url(new Uint8Array(await crypto.subtle.exportKey('spki', (other as CryptoKeyPair).publicKey)));
  await assert.rejects(() => w.verify({ ...key, publicKey: otherSpki }), (e: InstanceType<typeof BiometricError>) => e.code === 'failed');
});

// ---------- BiometricService with a fake AuthService ----------
function build(opts: { status?: string | null; confirmed?: boolean; locked?: boolean; unlockFails?: boolean } = {}) {
  const user = signal<{ firebaseUid: string; email: string; name: string } | null>({ firebaseUid: 'uid-1', email: 'a@b.c', name: 'A' });
  const state = { status: opts.status === undefined ? 'active' : opts.status, confirmed: opts.confirmed ?? true };
  const lock = signal(opts.locked ? { firebaseUid: 'uid-1', email: 'a@b.c', name: 'A', at: 'x' } : null);
  const calls = { unlock: 0, confirm: [] as string[] };
  const auth = {
    user,
    lockedAccount: lock,
    linkedProviders: () => [],
    effectiveStatus: () => state.status,
    recentlyConfirmed: () => state.confirmed,
    confirmPassword: async (p: string) => {
      calls.confirm.push(p);
      if (p !== 'right') throw new AuthFailure('auth/wrong-password', 'That password is not correct.');
      state.confirmed = true;
    },
    unlock: async () => {
      calls.unlock++;
      if (opts.unlockFails) throw new AuthFailure('auth/account-suspended', 'This account has been suspended. Contact the administrator.');
      return {} as never;
    },
  };
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: WebAuthnService, useValue: new WebAuthnService() },
      { provide: FaceService, useValue: { isCameraSupported: () => true } },
      BiometricService,
    ],
  });
  const bio = injector.get(BiometricService); // the same instance the settings component receives
  return { bio, auth, state, calls, injector, lock };
}

test('face ID is on: saving needs a recent password and an active account; only numbers are stored', async () => {
  await reset();
  assert.equal(FACE_SIGN_IN_ENABLED, true);
  const sample = [Array.from({ length: 128 }, () => 0.1)];
  const stale = build({ confirmed: false });
  assert.throws(() => stale.bio.saveFace(sample), (e: InstanceType<typeof AuthFailure>) => e.code === 'auth/requires-recent-login');
  assert.throws(() => build({ status: 'suspended' }).bio.saveFace(sample), BiometricError);
  assert.equal(biometricStore.getFace('uid-1'), null, 'nothing stored without a password or for a restricted account');
  const { bio } = build();
  assert.equal((await bio.support()).face, true, 'a camera is enough');
  bio.saveFace(sample);
  assert.deepEqual(biometricStore.getFace('uid-1')?.descriptors, sample);
  assert.deepEqual(bio.enrolled(), ['face']);
  assert.equal(bio.canLock(), true, 'a saved face keeps the session locked on Logout, so Face ID can open it');
  assert.ok(!/image|data:|password|token/i.test(JSON.stringify(biometricStore.getFace('uid-1'))), 'no picture or secret');
});

test('face ID sign-in: only the account whose session waits on this device, then the account is re-checked', async () => {
  await reset();
  biometricStore.setFace('uid-1', { descriptors: [Array.from({ length: 128 }, () => 0.1)], createdAt: '2027-01-01T00:00:00.000Z' });
  const none = build();
  assert.equal(none.bio.canSignIn('face'), false, 'no saved session here: nothing to unlock');
  assert.deepEqual(none.bio.faceCandidates(), []);
  const { bio, calls } = build({ locked: true });
  assert.equal(bio.canSignIn('face'), true);
  assert.deepEqual(bio.faceCandidates().map((c: { userId: string }) => c.userId), ['uid-1'], 'the camera only compares with this account');
  await assert.rejects(() => bio.signInWithFace('uid-2'), (e: InstanceType<typeof BiometricError>) => e.code === 'not-enrolled');
  assert.equal(calls.unlock, 0);
  await bio.signInWithFace('uid-1');
  assert.equal(calls.unlock, 1, 'a match opens the saved session through the same unlock path as fingerprint');
  const suspended = build({ locked: true, unlockFails: true });
  await assert.rejects(() => suspended.bio.signInWithFace('uid-1'), (e: InstanceType<typeof AuthFailure>) => /suspended/.test(e.message));
});

test('face file: loads back for the same account only, after a recent password', async () => {
  await reset();
  biometricStore.setFace('uid-1', { descriptors: [Array.from({ length: 128 }, () => 0.1)], createdAt: '2027-01-01T00:00:00.000Z' });
  const text = biometricStore.exportFace('uid-1')!;
  biometricStore.setFace('uid-1', null);
  const file = (t: string) => ({ size: t.length, text: async () => t }) as unknown as File;
  const stale = build({ confirmed: false });
  await assert.rejects(() => stale.bio.loadFaceFile(file(text)), (e: InstanceType<typeof AuthFailure>) => e.code === 'auth/requires-recent-login');
  const { bio } = build();
  await assert.rejects(() => bio.loadFaceFile(file('{}')), /not a valid face file/);
  await assert.rejects(() => bio.loadFaceFile(file(text.replace('uid-1', 'uid-2'))), /different account/);
  assert.equal(biometricStore.getFace('uid-1'), null);
  await bio.loadFaceFile(file(text));
  assert.deepEqual(bio.enrolled(), ['face']);
});

test('saved face data can be removed without a password (it only deletes data)', async () => {
  await reset();
  const { bio } = build({ confirmed: false });
  biometricStore.setFace('uid-1', { descriptors: [Array.from({ length: 128 }, () => 0.1)], createdAt: '2027-01-01T00:00:00.000Z' });
  assert.deepEqual(bio.enrolled(), ['face']);
  await bio.remove('face');
  assert.deepEqual(bio.enrolled(), []);
  assert.equal(biometricStore.getFace('uid-1'), null);
});

test('device unlock: enrolling needs a password confirmed in the last 5 minutes and an active account', async () => {
  await reset();
  const stale = build({ confirmed: false });
  await assert.rejects(() => stale.bio.enrollFingerprint(), (e: InstanceType<typeof AuthFailure>) => e.code === 'auth/requires-recent-login');
  assert.equal(biometricStore.get('uid-1'), null);
  for (const status of ['suspended', 'rejected', 'pending', null]) {
    const t = build({ status });
    await assert.rejects(() => t.bio.enrollFingerprint(), BiometricError, String(status));
  }
  assert.equal(biometricStore.get('uid-1'), null, 'a restricted account stores nothing');
  const ok = build();
  await ok.bio.enrollFingerprint();
  assert.deepEqual(ok.bio.enrolled(), ['fingerprint']);
  assert.ok(ok.bio.enrolledSince('fingerprint'));
  assert.equal(ok.bio.canLock(), true);
  const stored = JSON.stringify([...mem.values()]);
  assert.ok(!/password|token|descriptor|image/i.test(stored), 'only a credential id and a public key are stored');
});

test('device unlock: cancelling or an unsupported device enrolls nothing', async () => {
  await reset();
  const t = build();
  device.mode = 'cancel';
  await assert.rejects(() => t.bio.enrollFingerprint(), (e: InstanceType<typeof BiometricError>) => e.code === 'cancelled');
  device.mode = 'ok';
  device.supported = false;
  installBrowser();
  await assert.rejects(() => t.bio.enrollFingerprint(), (e: InstanceType<typeof BiometricError>) => e.code === 'unsupported');
  assert.deepEqual(t.bio.enrolled(), []);
  assert.equal((await t.bio.support()).fingerprint, false);
});

test('device unlock: removing needs a recent password and revokes it on this device', async () => {
  await reset();
  const t = build();
  await t.bio.enrollFingerprint();
  t.state.confirmed = false;
  await assert.rejects(() => t.bio.remove('fingerprint'), (e: InstanceType<typeof AuthFailure>) => e.code === 'auth/requires-recent-login');
  assert.deepEqual(t.bio.enrolled(), ['fingerprint']);
  t.state.confirmed = true;
  await t.bio.remove('fingerprint');
  assert.deepEqual(t.bio.enrolled(), []);
  assert.equal(t.bio.canLock(), false);
});

test('device unlock sign-in: needs the saved session and a passing device check; cancel and failure open nothing', async () => {
  await reset();
  const none = build({ locked: true });
  await assert.rejects(() => none.bio.signInWithFingerprint(), (e: InstanceType<typeof BiometricError>) => e.code === 'not-enrolled');
  const t = build({ locked: true });
  await t.bio.enrollFingerprint();
  device.mode = 'cancel';
  await assert.rejects(() => t.bio.signInWithFingerprint(), (e: InstanceType<typeof BiometricError>) => e.code === 'cancelled');
  device.mode = 'badsig';
  await assert.rejects(() => t.bio.signInWithFingerprint(), (e: InstanceType<typeof BiometricError>) => e.code === 'failed');
  assert.equal(t.calls.unlock, 0, 'a cancelled or failed check never unlocks');
  device.mode = 'ok';
  await t.bio.signInWithFingerprint();
  assert.equal(t.calls.unlock, 1);
  assert.equal(t.bio.canSignIn('fingerprint'), true);
});

test('device unlock sign-in: a restricted account is still refused (the account is re-checked on unlock)', async () => {
  await reset();
  const t = build({ locked: true, unlockFails: true });
  await t.bio.enrollFingerprint();
  await assert.rejects(() => t.bio.signInWithFingerprint(), (e: InstanceType<typeof AuthFailure>) => /suspended/.test(e.message));
});

// ---------- the settings component ----------
function settings(opts: Parameters<typeof build>[0] = {}) {
  const t = build(opts);
  const c = runInInjectionContext(t.injector, () => new BiometricSettingsComponent());
  return { ...t, c };
}

test('settings: availability is checked and an unsupported device keeps the password fallback', async () => {
  await reset();
  device.supported = false;
  installBrowser();
  const { c } = settings();
  let checked: boolean | null = null;
  c.checked.subscribe((v: boolean) => (checked = v));
  await c.ngOnInit();
  assert.deepEqual(c.supported(), { face: true, fingerprint: false }, 'no passkey support, but the camera still allows Face ID');
  assert.equal(checked, true);
});

test('settings: turning on asks for the password first; a wrong password changes nothing; then it enrolls', async () => {
  await reset();
  const { c, bio, calls } = settings({ confirmed: false });
  await c.ngOnInit();
  await c.enable('fingerprint');
  assert.deepEqual(c.ask(), { method: 'fingerprint', action: 'enable' });
  assert.deepEqual(bio.enrolled(), []);
  await c.confirm('wrong');
  assert.equal(c.message()?.ok, false);
  assert.ok(c.ask(), 'still asking');
  await c.confirm('right');
  assert.equal(c.ask(), null);
  assert.deepEqual(calls.confirm, ['wrong', 'right']);
  await c.enable('fingerprint');
  assert.equal(c.state(), 'success');
  assert.deepEqual(bio.enrolled(), ['fingerprint']);
  assert.match(c.since('fingerprint'), /\d/);
});

test('settings: a cancelled device prompt shows an error and counts as a failure', async () => {
  await reset();
  const { c, bio } = settings();
  let failed = 0;
  c.failed.subscribe(() => failed++);
  device.mode = 'cancel';
  await c.enable('fingerprint');
  assert.equal(c.state(), 'error');
  assert.equal(c.message()?.ok, false);
  assert.equal(failed, 1);
  assert.deepEqual(bio.enrolled(), []);
});

test('settings: two cards, Face ID (camera) and Fingerprint (device passkey)', async () => {
  await reset();
  const { c, bio } = settings();
  assert.deepEqual(c.cards().map((x: { id: string }) => x.id), ['face-id', 'fingerprint']);
  assert.deepEqual(c.cards().map((x: { method: string }) => x.method), ['face', 'fingerprint']);
  assert.deepEqual(c.cards().map((x: { icon: string }) => x.icon), ['face', 'fingerprint']);
  assert.equal(bio.deviceHintKey, 'bio.device.other', 'a device the page cannot name gets the general label');
});

test('settings: Face ID asks for the password, then opens the camera; the samples are saved and the file is offered', async () => {
  await reset();
  const { c, bio } = settings({ confirmed: false });
  await c.ngOnInit();
  await c.enable('face');
  assert.deepEqual(c.ask(), { method: 'face', action: 'enable' });
  assert.equal(c.capturing(), false, 'no camera before the password');
  await c.confirm('right');
  await c.enable('face');
  assert.equal(c.capturing(), true, 'the camera panel opens');
  await c.onFaceDone({ mode: 'enroll', descriptors: [Array.from({ length: 128 }, () => 0.2)] });
  assert.equal(c.capturing(), false);
  assert.equal(c.state(), 'success');
  assert.deepEqual(bio.enrolled(), ['face']);
  assert.match(c.message()?.text ?? '', /file was not saved/, 'no file API in this test: it says so instead of claiming a saved file');
  await c.disable('face');
  assert.deepEqual(bio.enrolled(), []);
});

test('settings: loading a face file asks for the password first', async () => {
  await reset();
  const { c } = settings({ confirmed: false });
  let clicked = 0;
  const input = { value: 'x', click: () => clicked++ } as unknown as HTMLInputElement;
  c.pickFaceFile(input);
  assert.deepEqual(c.ask(), { method: 'face', action: 'load' });
  assert.equal(clicked, 0);
  await c.confirm('right');
  c.pickFaceFile(input);
  assert.equal(clicked, 1, 'the file picker opens after the password');
});

test('device names: only labels, from the user agent; the device still decides face, finger or PIN', () => {
  const cases: [string, string][] = [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', 'apple'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15', 'apple'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0', 'windows'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile', 'android'],
    ['Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0', 'other'],
  ];
  for (const [ua, kind] of cases) assert.equal(deviceKindOf(ua), kind, ua);
  for (const kind of ['apple', 'windows', 'android', 'other'] as const) assert.match(DEVICE_HINT_KEYS[kind], /^bio\.device\./);
});

test('settings: removing needs the password, then revokes and says the device may still list the passkey', async () => {
  await reset();
  const t = settings();
  await t.bio.enrollFingerprint();
  t.state.confirmed = false;
  await t.c.disable('fingerprint');
  assert.deepEqual(t.c.ask(), { method: 'fingerprint', action: 'remove' });
  assert.deepEqual(t.bio.enrolled(), ['fingerprint']);
  await t.c.confirm('right');
  await t.c.disable('fingerprint');
  assert.deepEqual(t.bio.enrolled(), []);
  assert.match(t.c.message()?.text ?? '', /may still list/);
});
