// Phase 03: login page, reset password page, return URLs and role routing. Component classes are created with fake
// services (no TestBed, no Firebase, no network). Guards and landing pages are CLIENT-SIDE ONLY: docs/AUTHORIZATION.md.
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoginComponent } from '../../../features/public/auth/pages/login/login.component';
import { ResetPasswordComponent } from '../../../features/public/auth/pages/reset-password/reset-password.component';
import { landingUrl, roleHome, safeReturnUrl } from '../auth.models';
import type { AppUser, UserRole } from '../auth.models';
import { AuthFailure, AuthService } from '../auth.service';
import { BiometricService } from '../biometric.service';
import { FaceService } from '../face.service';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';

const me = (role: UserRole, status: AppUser['status'] = 'active', over: Partial<AppUser> = {}): AppUser =>
  ({ id: '1', firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', role, status, statusReason: '', companyId: null, serviceCategoryId: null, emailVerified: true, ...over });

// ---------- return URLs and where each account lands ----------
test('return URLs: only in-app paths this account may use are followed', () => {
  assert.equal(safeReturnUrl('customer', '/events'), '/events');
  assert.equal(safeReturnUrl('customer', '/products?page=2#top'), '/products?page=2#top');
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', 'evil', '', null, undefined, '/a b', '/x\ty', '/x\ny', '/\u0000', '/%0d%0a'.replace('%0d%0a', '\r\n'), '/a\\b']) {
    assert.equal(safeReturnUrl('customer', bad as string), null, JSON.stringify(bad));
  }
  assert.equal(safeReturnUrl('customer', '/' + 'a'.repeat(2100)), null, 'absurdly long');
  // auth pages would loop back to sign in
  for (const loop of ['/auth/login', '/auth/register', '/AUTH/login?x=1', '/auth']) assert.equal(safeReturnUrl('customer', loop), null, loop);
  // a dashboard is only followed by the account that owns it
  assert.equal(safeReturnUrl('admin', '/dashboard/admin/companies'), '/dashboard/admin/companies');
  assert.equal(safeReturnUrl('company', '/dashboard/company/products'), '/dashboard/company/products');
  assert.equal(safeReturnUrl('service_provider', '/dashboard/service-provider/bookings'), '/dashboard/service-provider/bookings');
  assert.equal(safeReturnUrl('customer', '/dashboard/admin'), null);
  assert.equal(safeReturnUrl('customer', '/dashboard/company'), null);
  assert.equal(safeReturnUrl('company', '/dashboard/admin'), null);
  assert.equal(safeReturnUrl('service_provider', '/dashboard/company'), null);
  assert.equal(safeReturnUrl('admin', '/dashboard/administrator'), null, 'a longer name is not the same dashboard');
  assert.equal(safeReturnUrl('customer', '/dashboard'), null);
});

test('landing: unverified email first, then approval, then a safe return URL, then the role home', () => {
  assert.equal(landingUrl(me('customer'), '/events', false), '/auth/verify-email');
  assert.equal(landingUrl(me('company', 'pending'), null, false), '/auth/verify-email', 'verification comes before approval');
  assert.equal(landingUrl(me('company', 'pending')), '/auth/pending');
  assert.equal(landingUrl(me('service_provider', 'rejected'), '/dashboard/service-provider'), '/auth/pending');
  assert.equal(landingUrl(me('customer'), '/events'), '/events');
  assert.equal(landingUrl(me('customer'), '/dashboard/admin'), '/', 'an unauthorized return URL falls back to home');
  assert.equal(landingUrl(me('admin'), '/auth/login'), '/dashboard/admin');
  assert.equal(landingUrl(me('admin'), '//evil.example'), roleHome('admin'));
});

test('dynamic routing: all four roles, and a provider of each of the eight categories, land on their own dashboard', () => {
  assert.equal(landingUrl(me('admin')), '/dashboard/admin');
  assert.equal(landingUrl(me('customer')), '/');
  assert.equal(landingUrl(me('company')), '/dashboard/company');
  assert.equal(SERVICE_CATEGORY_SLUGS.length, 8);
  for (const slug of SERVICE_CATEGORY_SLUGS) {
    const provider = me('service_provider', 'active', { serviceCategoryId: slug });
    assert.equal(landingUrl(provider), '/dashboard/service-provider', slug);
    assert.equal(landingUrl(me('service_provider', 'pending', { serviceCategoryId: slug })), '/auth/pending', slug);
    assert.equal(landingUrl(provider, '/dashboard/service-provider/bookings'), '/dashboard/service-provider/bookings', slug);
    assert.equal(landingUrl(provider, '/dashboard/admin'), '/dashboard/service-provider', slug);
  }
});

// ---------- login page ----------
function loginPage(over: Record<string, unknown> = {}, query: Record<string, string> = {}) {
  const nav: string[] = [];
  const calls = { signIn: [] as string[][] };
  const auth = {
    lockedAccount: signal(null), sessionNotice: signal(''), needsEmailVerification: () => false, effectiveStatus: () => null,
    signIn: async (e: string, p: string) => { calls.signIn.push([e, p]); return me('customer'); },
    ...over,
  };
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: Router, useValue: { navigateByUrl: async (u: string) => { nav.push(u); return true; } } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => query[k] ?? null } } } },
      { provide: BiometricService, useValue: { support: async () => ({ face: false, fingerprint: false }), canSignIn: () => false } },
      { provide: FaceService, useValue: { preload: () => {} } },
    ],
  });
  const c = runInInjectionContext(injector, () => new LoginComponent());
  return { c, nav, calls, auth };
}
const fill = (c: LoginComponent, email = ' a@b.co ', password = 'Passw0rd!') => c.form.setValue({ email, password });

test('login: empty or invalid fields stop before Firebase and show messages', async () => {
  const { c, calls } = loginPage();
  await c.submit();
  assert.equal(calls.signIn.length, 0);
  assert.ok(c.email.touched && c.password.touched);
  fill(c, 'not-an-email', 'x');
  await c.submit();
  assert.equal(calls.signIn.length, 0);
  assert.ok(c.email.hasError('email') || c.email.invalid);
  assert.equal(c.loading(), false);
});

test('login: success trims the email and goes to the role home; a safe return URL wins', async () => {
  const a = loginPage();
  fill(a.c);
  await a.c.submit();
  assert.deepEqual(a.calls.signIn, [['a@b.co', 'Passw0rd!']]);
  assert.deepEqual(a.nav, ['/']);
  assert.equal(a.c.loading(), false);

  const admin = loginPage({ signIn: async () => me('admin') }, { returnUrl: '/dashboard/admin/companies' });
  fill(admin.c); await admin.c.submit();
  assert.deepEqual(admin.nav, ['/dashboard/admin/companies']);

  const hostile = loginPage({ signIn: async () => me('customer') }, { returnUrl: '//evil.example' });
  fill(hostile.c); await hostile.c.submit();
  assert.deepEqual(hostile.nav, ['/']);

  const foreignDashboard = loginPage({ signIn: async () => me('customer') }, { returnUrl: '/dashboard/admin' });
  fill(foreignDashboard.c); await foreignDashboard.c.submit();
  assert.deepEqual(foreignDashboard.nav, ['/'], 'a customer is not sent to the admin dashboard');
});

test('login: unverified email goes to verification; pending and rejected businesses to the approval page', async () => {
  const unverified = loginPage({ needsEmailVerification: () => true, signIn: async () => me('company', 'pending') });
  fill(unverified.c); await unverified.c.submit();
  assert.deepEqual(unverified.nav, ['/auth/verify-email']);

  for (const status of ['pending', 'rejected'] as const) {
    const p = loginPage({ signIn: async () => me('service_provider', status) });
    fill(p.c); await p.c.submit();
    assert.deepEqual(p.nav, ['/auth/pending'], status);
  }
});

test('login: wrong password, suspended, rejected, missing profile and outage each show their own message', async () => {
  const cases: [string, string][] = [
    ['auth/invalid-credential', 'Email or password is incorrect.'],
    ['auth/suspended', 'This account has been suspended. Contact the administrator.'],
    ['auth/rejected', 'This account was not approved. Contact the administrator.'],
    ['auth/profile-unverified', 'Verify your email address first, then sign in again.'],
    ['auth/company-missing', 'The company of this account could not be found. Contact the administrator.'],
    ['auth/network-request-failed', 'Network error. Check your connection and try again.'],
  ];
  for (const [code, message] of cases) {
    const p = loginPage({ signIn: async () => { throw new AuthFailure(code, message); } });
    fill(p.c); await p.c.submit();
    assert.equal(p.c.error(), message, code);
    assert.deepEqual(p.nav, [], 'stays on the login page');
    assert.equal(p.c.loading(), false, 'the button is usable again');
  }
  const odd = loginPage({ signIn: async () => { throw new Error('boom secret detail'); } });
  fill(odd.c); await odd.c.submit();
  assert.equal(odd.c.error(), 'Something went wrong. Please try again.', 'internal details are never shown');
});

test('login: a second submit while signing in does nothing (no duplicate Firebase calls)', async () => {
  let release!: () => void;
  const slow = loginPage({ signIn: (e: string, p: string) => new Promise<AppUser>((resolve) => { release = () => resolve(me('customer')); void e; void p; }) });
  fill(slow.c);
  const first = slow.c.submit();
  assert.equal(slow.c.loading(), true);
  await slow.c.submit();
  await slow.c.submit();
  release();
  await first;
  assert.equal(slow.nav.length, 1, 'navigated once');
  assert.equal(slow.c.loading(), false);
});

test('login: password visibility toggles; the session notice and biometric entry points are still there', () => {
  const p = loginPage({ sessionNotice: signal('This account has been suspended. Contact the administrator.') });
  assert.equal(p.c.showPassword(), false);
  p.c.showPassword.set(true);
  assert.equal(p.c.showPassword(), true);
  assert.match(p.c.notice(), /suspended/);
  // the device-unlock entry point, verify() and the scan state stay; face is not offered
  assert.deepEqual(p.c.methods.map((m) => m.method), ['fingerprint'], 'face sign-in is switched off');
  assert.equal(typeof p.c.verify, 'function');
  assert.equal(p.c.available('face'), false, 'hidden until a method is enrolled on this device');
});

// ---------- reset password page ----------
function resetPage(send: (email: string) => Promise<void> = async () => {}) {
  const sent: string[] = [];
  const injector = Injector.create({ providers: [{ provide: AuthService, useValue: { sendPasswordReset: async (e: string) => { sent.push(e); await send(e); } } }] });
  const c = runInInjectionContext(injector, () => new ResetPasswordComponent());
  return { c, sent };
}

test('reset password: validates the address, then sends once and shows the same neutral result', async () => {
  const { c, sent } = resetPage();
  await c.submit();
  assert.equal(sent.length, 0);
  c.email.setValue('nope');
  await c.submit();
  assert.equal(sent.length, 0, 'invalid address');
  c.email.setValue('  Cara@X.test ');
  await c.submit();
  assert.deepEqual(sent, ['Cara@X.test']);
  assert.equal(c.sent(), true);
  assert.equal(c.error(), '');
  assert.ok(c.wait() > 0, 'a cool-down starts');
  c.ngOnDestroy();
});

test('reset password: an unknown address looks exactly like a known one (no account enumeration)', async () => {
  const unknown = resetPage(async () => { throw new AuthFailure('auth/user-not-found', 'x'); });
  unknown.c.email.setValue('ghost@x.test');
  await unknown.c.submit();
  assert.equal(unknown.c.sent(), true);
  assert.equal(unknown.c.error(), '');
  unknown.c.ngOnDestroy();
});

test('reset password: real failures are shown, repeated submits are blocked, the form can be reopened', async () => {
  const down = resetPage(async () => { throw new AuthFailure('auth/network-request-failed', 'Network error. Check your connection and try again.'); });
  down.c.email.setValue('a@b.co');
  await down.c.submit();
  assert.equal(down.c.sent(), false);
  assert.match(down.c.error(), /Network error/);
  assert.equal(down.c.loading(), false);

  let release!: () => void;
  const slow = resetPage(() => new Promise<void>((resolve) => { release = resolve; }));
  slow.c.email.setValue('a@b.co');
  const first = slow.c.submit();
  await slow.c.submit();
  release();
  await first;
  assert.equal(slow.sent.length, 1, 'a second click while sending does nothing');
  await slow.c.submit();
  assert.equal(slow.sent.length, 1, 'and neither does one during the cool-down');
  slow.c.change();
  assert.equal(slow.c.sent(), false, 'the user can go back to the form');
  await slow.c.submit();
  assert.equal(slow.sent.length, 1, 'but still waits out the cool-down');
  slow.c.wait.set(0);
  const again = slow.c.submit();
  release();
  await again;
  assert.equal(slow.sent.length, 2, 'then it works again');
  slow.c.ngOnDestroy();
  down.c.ngOnDestroy();
});
