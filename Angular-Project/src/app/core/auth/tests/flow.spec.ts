// Navigation after registration (Phase 02): verification first, then approval, then the dashboard. Direct route
// access, rejected and suspended accounts. Guards are CLIENT-SIDE ONLY: they decide what the app shows, they do not
// protect MockAPI data (docs/AUTHORIZATION.md).
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { Router } from '@angular/router';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VerifyEmailComponent } from '../../../features/public/auth/pages/verify-email/verify-email.component';
import { authGuard, categoryGuard, enrollGuard, roleGuard } from '../auth.guards';
import { landingUrl, roleHome } from '../auth.models';
import type { AppUser } from '../auth.models';
import { AuthFailure, AuthService } from '../auth.service';
import { AuthorizationService } from '../authorization.service';

const router = { createUrlTree: (cmds: string[], extras?: { queryParams?: object }) => ({ url: cmds.join(''), ...extras }), navigateByUrl: async () => true };
const base = { whenReady: async () => {}, revalidate: async () => {}, verifiedRecently: () => true, isLoggedIn: () => true, needsEmailVerification: () => false, needsEnrollment: () => false, hasRole: () => true, isAwaitingApproval: () => false };

async function run(guard: any, auth: Record<string, unknown>, hasCategory = true): Promise<any> {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: { ...base, ...auth } },
      { provide: Router, useValue: router },
      { provide: AuthorizationService, useValue: { hasCategory: async () => hasCategory } },
    ],
  });
  return runInInjectionContext(injector, () => guard({}, { url: '/dashboard/company' }));
}

test('signed out visitors are sent to sign in and come back to the page they asked for', async () => {
  for (const g of [authGuard, roleGuard(['company']), categoryGuard(['delivery'])]) {
    const r = await run(g, { isLoggedIn: () => false, hasRole: () => false });
    assert.equal(r.url, '/auth/login');
    assert.deepEqual(r.queryParams, { returnUrl: '/dashboard/company' });
  }
  assert.equal((await run(enrollGuard, { isLoggedIn: () => false })).url, '/auth/login');
});

test('an unverified email stops every protected route and leads to the verification page', async () => {
  const unverified = { needsEmailVerification: () => true };
  for (const g of [authGuard, roleGuard(['company']), categoryGuard(['delivery'])]) {
    assert.equal((await run(g, unverified)).url, '/auth/verify-email');
  }
  // verification comes before the enrollment step
  assert.equal((await run(authGuard, { ...unverified, needsEnrollment: () => true })).url, '/auth/verify-email');
  assert.equal((await run(authGuard, { needsEnrollment: () => true })).url, '/auth/enroll');
});

test('a verified but unapproved business is sent to the approval page, not to its dashboard', async () => {
  const pending = { hasRole: () => false, isAwaitingApproval: () => true };
  assert.equal((await run(roleGuard(['company']), pending)).url, '/auth/pending');
  assert.equal((await run(roleGuard(['service_provider']), pending)).url, '/auth/pending');
  assert.equal((await run(categoryGuard(['delivery']), pending, false)).url, '/auth/pending');
});

test('direct route access: the wrong role gets the forbidden page, the right one gets in', async () => {
  assert.equal((await run(roleGuard(['admin']), { hasRole: () => false })).url, '/auth/forbidden', 'a customer typing /dashboard/admin');
  assert.equal((await run(roleGuard(['company']), { hasRole: () => false })).url, '/auth/forbidden', 'a provider typing /dashboard/company');
  assert.equal((await run(categoryGuard(['delivery']), {}, false)).url, '/auth/forbidden', 'another category');
  assert.equal(await run(roleGuard(['company']), {}), true);
  assert.equal(await run(categoryGuard(['delivery']), {}, true), true);
});

test('where each account lands after signing in: approval page for pending and rejected, otherwise its home', () => {
  const u = (role: AppUser['role'], status: AppUser['status']): AppUser =>
    ({ id: '1', firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', role, status, statusReason: '', companyId: null, serviceCategoryId: null, emailVerified: true });
  assert.equal(landingUrl(u('company', 'pending')), '/auth/pending');
  assert.equal(landingUrl(u('service_provider', 'pending')), '/auth/pending');
  assert.equal(landingUrl(u('company', 'rejected')), '/auth/pending', 'a rejected business can read its decision');
  assert.equal(landingUrl(u('company', 'rejected'), '/dashboard/company'), '/auth/pending', 'and is not sent to protected pages');
  assert.equal(landingUrl(u('customer', 'active')), '/');
  assert.equal(landingUrl(u('company', 'active')), roleHome('company'));
  assert.equal(landingUrl(u('service_provider', 'active')), '/dashboard/service-provider');
  assert.equal(landingUrl(u('admin', 'active')), '/dashboard/admin');
  assert.equal(landingUrl(u('customer', 'active'), '/events'), '/events');
  assert.equal(landingUrl(u('customer', 'active'), '//evil.example'), '/', 'no open redirect');
});

// ---------- the verification page ----------
function page(over: Record<string, unknown> = {}, me: Partial<AppUser> = {}) {
  const nav: string[] = [];
  const calls = { refresh: 0, resend: 0, signOut: 0 };
  const user = { id: '1', firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', role: 'customer', status: 'active', statusReason: '', companyId: null, serviceCategoryId: null, emailVerified: false, ...me } as AppUser;
  const auth = {
    user: signal(user), isLoggedIn: () => true, needsEmailVerification: () => true,
    refreshEmailVerification: async () => { calls.refresh++; return false; },
    resendVerificationEmail: async () => { calls.resend++; },
    signOut: async () => { calls.signOut++; },
    ...over,
  };
  const injector = Injector.create({ providers: [{ provide: AuthService, useValue: auth }, { provide: Router, useValue: { navigateByUrl: async (u: string) => { nav.push(u); return true; } } }] });
  const c = runInInjectionContext(injector, () => new VerifyEmailComponent());
  return { c, nav, calls };
}

test('verification page: signed-out visitors and already verified accounts are sent on', async () => {
  const out = page({ isLoggedIn: () => false });
  out.c.ngOnInit(); out.c.ngOnDestroy();
  assert.deepEqual(out.nav, ['/auth/login']);
  const done = page({ needsEmailVerification: () => false }, { role: 'company', status: 'pending' });
  done.c.ngOnInit(); done.c.ngOnDestroy();
  await Promise.resolve();
  assert.deepEqual(done.nav, ['/auth/pending'], 'verified business: waiting for approval');
});

test('verification page: not verified yet shows a message; verified customer continues, verified business waits for approval', async () => {
  const p = page();
  p.c.ngOnInit();
  await p.c.check();
  assert.match(p.c.error(), /not verified yet/);
  assert.deepEqual(p.nav, []);
  p.c.ngOnDestroy();

  const customer = page({ refreshEmailVerification: async () => true });
  customer.c.ngOnInit(); await customer.c.check(); customer.c.ngOnDestroy();
  assert.deepEqual(customer.nav, ['/']);

  const business = page({ refreshEmailVerification: async () => true }, { role: 'service_provider', status: 'pending' });
  business.c.ngOnInit(); await business.c.check(); business.c.ngOnDestroy();
  assert.deepEqual(business.nav, ['/auth/pending']);
});

test('verification page: resend waits out the cool-down, then works, and failures are shown', async () => {
  const p = page();
  p.c.ngOnInit();
  assert.ok(p.c.wait() > 0);
  await p.c.resend();
  assert.equal(p.calls.resend, 0, 'too soon');
  p.c.wait.set(0);
  await p.c.resend();
  assert.equal(p.calls.resend, 1);
  assert.match(p.c.message(), /new verification email/);
  assert.ok(p.c.wait() > 0);
  p.c.ngOnDestroy();

  const bad = page({ resendVerificationEmail: async () => { throw new AuthFailure('auth/too-many-requests', 'Too many attempts. Please try again later.'); } });
  bad.c.ngOnInit(); bad.c.wait.set(0);
  await bad.c.resend();
  assert.match(bad.c.error(), /Too many/);
  bad.c.ngOnDestroy();
});

test('verification page: signing out goes back to sign in', async () => {
  const p = page();
  p.c.ngOnInit(); await p.c.logout(); p.c.ngOnDestroy();
  assert.equal(p.calls.signOut, 1);
  assert.deepEqual(p.nav, ['/auth/login']);
});

test('guards re-check the account first: a suspension made while the session was open sends the user to sign in', async () => {
  let live = true;
  const gone = { revalidate: async () => { live = false; }, isLoggedIn: () => live, hasRole: () => live };
  for (const g of [authGuard, roleGuard(['company']), categoryGuard(['delivery'])]) {
    live = true;
    const r = await run(g, gone);
    assert.equal(r.url, '/auth/login', 'the check runs before the guard decides');
    assert.deepEqual(r.queryParams, { returnUrl: '/dashboard/company' });
  }
});

test('stale authorization: administrator and business routes close when the API cannot confirm the account; customers are unaffected', async () => {
  const stale = { verifiedRecently: () => false };
  assert.equal((await run(roleGuard(['admin']), stale)).url, '/auth/forbidden');
  assert.equal((await run(roleGuard(['company']), stale)).url, '/auth/forbidden');
  assert.equal((await run(roleGuard(['service_provider']), stale)).url, '/auth/forbidden');
  assert.equal(await run(roleGuard(['customer']), stale), true);
  assert.equal(await run(roleGuard(['company']), { verifiedRecently: () => true }), true);
});
