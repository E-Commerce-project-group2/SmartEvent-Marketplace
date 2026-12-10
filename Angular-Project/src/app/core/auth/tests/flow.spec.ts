// Navigation after registration (Phase 02): enrollment, then approval, then the dashboard. Direct route
// access, rejected and suspended accounts. Guards are CLIENT-SIDE ONLY: they decide what the app shows, they do not
// protect MockAPI data (docs/AUTHORIZATION.md).
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { Router } from '@angular/router';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authGuard, categoryExcludedGuard, categoryGuard, enrollGuard, roleGuard } from '../auth.guards';
import { landingUrl, roleHome } from '../auth.models';
import type { AppUser } from '../auth.models';
import { AuthFailure, AuthService } from '../auth.service';
import { AuthorizationService } from '../authorization.service';

const router = { createUrlTree: (cmds: string[], extras?: { queryParams?: object }) => ({ url: cmds.join(''), ...extras }), navigateByUrl: async () => true };
const base = { whenReady: async () => {}, revalidate: async () => {}, verifiedRecently: () => true, isLoggedIn: () => true, needsEnrollment: () => false, hasRole: () => true, isAwaitingApproval: () => false };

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

test('a signed-in account that must finish enrollment is sent to the enrollment page', async () => {
  assert.equal((await run(authGuard, { needsEnrollment: () => true })).url, '/auth/enroll');
});

test('an unapproved business is sent to the approval page, not to its dashboard', async () => {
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

// ---- guest shopping: the cart is open to everyone, checkout is for a signed-in customer, and the page asked for is kept ----

async function runAt(guard: any, auth: Record<string, unknown>, url: string, queryParams: Record<string, string> = {}): Promise<any> {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: { ...base, ...auth } },
      { provide: Router, useValue: router },
    ],
  });
  const route = { queryParamMap: { get: (key: string) => queryParams[key] ?? null } };
  return runInInjectionContext(injector, () => guard(route, { url }));
}

test('checkout and payment: a guest is sent to sign in and returns to the page asked for', async () => {
  for (const url of ['/cart/checkout', '/cart/payment?cartCheckout=abc']) {
    const r = await runAt(roleGuard(['customer']), { isLoggedIn: () => false, hasRole: () => false }, url);
    assert.equal(r.url, '/auth/login');
    assert.deepEqual(r.queryParams, { returnUrl: url });
  }
});

test('checkout and payment: a customer gets in, another role gets the forbidden page', async () => {
  assert.equal(await runAt(roleGuard(['customer']), {}, '/cart/checkout'), true);
  assert.equal((await runAt(roleGuard(['customer']), { hasRole: () => false }, '/cart/checkout')).url, '/auth/forbidden');
});

test('a new account that must finish enrollment keeps the page it asked for', async () => {
  const guards = [authGuard, roleGuard(['customer'])];
  for (const g of guards) {
    const r = await runAt(g, { needsEnrollment: () => true }, '/cart/checkout');
    assert.equal(r.url, '/auth/enroll');
    assert.deepEqual(r.queryParams, { returnUrl: '/cart/checkout' });
  }
});

test('the enrollment page sends a signed-out visitor to sign in without losing the return address', async () => {
  const r = await runAt(enrollGuard, { isLoggedIn: () => false }, '/auth/enroll', { returnUrl: '/cart/checkout' });
  assert.equal(r.url, '/auth/login');
  assert.deepEqual(r.queryParams, { returnUrl: '/cart/checkout' });
  assert.deepEqual((await runAt(enrollGuard, { isLoggedIn: () => false }, '/auth/enroll')).queryParams ?? {}, {});
});

// ---- categoryExcludedGuard (Delivery, Phase 1): "Hire delivery" is for every OTHER service-provider category,
// never the Delivery category itself. Unlike categoryGuard, an unresolved category is let through here - the real
// boundary is DeliveryCycleService.assertCanSupply() at the sensitive action, not this navigation gate. ----

async function runExcluded(guard: any, auth: Record<string, unknown>, serviceCategorySlug: string | null, role = 'service_provider'): Promise<any> {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: { ...base, ...auth } },
      { provide: Router, useValue: router },
      { provide: AuthorizationService, useValue: { context: async () => ({ role, serviceCategorySlug }) } },
    ],
  });
  return runInInjectionContext(injector, () => guard({}, { url: '/dashboard/service-provider/delivery' }));
}

test('categoryExcludedGuard: a service provider confirmed in the excluded category (Delivery) is sent to the forbidden page', async () => {
  assert.equal((await runExcluded(categoryExcludedGuard(['delivery']), {}, 'delivery')).url, '/auth/forbidden');
});

test('categoryExcludedGuard: a service provider confirmed in any other category gets in', async () => {
  assert.equal(await runExcluded(categoryExcludedGuard(['delivery']), {}, 'food-catering'), true);
});

test('categoryExcludedGuard: an unresolved category is let through, not treated as "confirmed excluded" - bug found in manual testing: a newly registered or otherwise unresolved service provider must still reach Hire delivery; assertCanSupply() remains the real boundary', async () => {
  assert.equal(await runExcluded(categoryExcludedGuard(['delivery']), {}, null), true);
});

test('categoryExcludedGuard: an unapproved business is sent to the approval page, not the forbidden page', async () => {
  const pending = { isAwaitingApproval: () => true };
  assert.equal((await runExcluded(categoryExcludedGuard(['delivery']), pending, 'delivery')).url, '/auth/pending');
});

test('categoryExcludedGuard: a role the category check does not apply to (reaching it only through its own unrelated route) is unaffected', async () => {
  assert.equal(await runExcluded(categoryExcludedGuard(['delivery']), {}, null, 'company'), true);
});

test('categoryExcludedGuard: signed-out visitors are sent to sign in, the same as every other guard', async () => {
  const r = await runExcluded(categoryExcludedGuard(['delivery']), { isLoggedIn: () => false }, 'food-catering');
  assert.equal(r.url, '/auth/login');
});

// ---- Regression (manual testing, 2026-12-10): an unreachable or slow category API must not look like a
// confirmed answer in either direction - categoryGuard keeps its fail-closed rule, categoryExcludedGuard keeps
// its "unresolved lets through" rule, instead of an uncaught rejection breaking navigation entirely. ----

test('categoryGuard: a hasCategory() failure (the category API is unreachable) fails closed, the same as a confirmed mismatch', async () => {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: base },
      { provide: Router, useValue: router },
      { provide: AuthorizationService, useValue: { hasCategory: async () => { throw new Error('network'); } } },
    ],
  });
  const r = await runInInjectionContext(injector, () => categoryGuard(['delivery'])({} as any, { url: '/dashboard/service-provider/deliveries' } as any));
  assert.equal((r as any).url, '/auth/forbidden');
});

test('categoryExcludedGuard: a context() failure (the category API is unreachable) is let through, the same as an unresolved category', async () => {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: base },
      { provide: Router, useValue: router },
      { provide: AuthorizationService, useValue: { context: async () => { throw new Error('network'); } } },
    ],
  });
  const r = await runInInjectionContext(injector, () => categoryExcludedGuard(['delivery'])({} as any, { url: '/dashboard/service-provider/delivery' } as any));
  assert.equal(r, true);
});
