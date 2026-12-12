// Phase 04: approval decisions, ownership, categories, direct URLs, navigation and the AI context. FRONTEND tests with an
// in-memory API: they prove what the app allows and refuses, NOT server-side authorization (MockAPI has none).
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NavbarComponent } from '../../../layouts/navbar/navbar.component';
import { ApiError } from '../../data/mock-api.service';
import { landingUrl } from '../auth.models';
import type { AppUser } from '../auth.models';
import { AuthService } from '../auth.service';
import { BiometricService } from '../biometric.service';
import { CartService } from '../../services/cart.service';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';
import { FULL_CATALOG, build, company, sessionOf, user } from './support';

const admin = () => user({ id: 'adm', firebaseUid: 'fba', email: 'adm@x.test', role: 'admin' });
const owner = (o: Parameters<typeof user>[0] = {}) => user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'company', status: 'active', companyId: 'c1', ...o });
const status = (e: unknown) => (e as ApiError).status;

function world(companyStatus: 'pending' | 'approved' | 'rejected' | 'suspended', actor = admin()) {
  const t = build(sessionOf(actor));
  t.api.data['users']!.push(admin(), owner(), user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' }));
  t.api.data['companies']!.push(company({ status: companyStatus }));
  return t;
}

// ---------- COMP-02: every decision, every starting state ----------
test('company decisions: each method works from its one valid state and is refused from every other', async () => {
  const methods: Record<string, { from: string; call: (t: ReturnType<typeof world>) => Promise<unknown>; to: string }> = {
    approve: { from: 'pending', to: 'approved', call: (t) => t.companies.approve('c1', 'adm') },
    reject: { from: 'pending', to: 'rejected', call: (t) => t.companies.reject('c1', 'Missing licence', 'adm') },
    suspend: { from: 'approved', to: 'suspended', call: (t) => t.companies.suspend('c1', 'Complaint', 'adm') },
    reinstate: { from: 'suspended', to: 'approved', call: (t) => t.companies.reinstate('c1', 'adm') },
    reopen: { from: 'rejected', to: 'pending', call: (t) => t.companies.reopen('c1', 'adm') },
  };
  for (const [name, m] of Object.entries(methods)) {
    const ok = world(m.from as 'pending');
    await m.call(ok);
    assert.equal(ok.api.data['companies']![0].status, m.to, `${name} from ${m.from}`);
    const last = ok.api.data['companies']![0].statusHistory.at(-1);
    assert.equal(last.byUserId, 'adm', `${name}: the actor is recorded`);
    // approving a suspended company is the same move as reinstating it, so approve is also valid from 'suspended'
    for (const other of ['pending', 'approved', 'rejected', 'suspended'].filter((s) => s !== m.from && !(name === 'approve' && s === 'suspended'))) {
      const t = world(other as 'pending');
      await assert.rejects(m.call(t), (e: unknown) => status(e) === 400 || status(e) === 409, `${name} from ${other}`);
      assert.equal(t.api.data['companies']![0].status, other, `${name} from ${other} changed nothing`);
    }
  }
});

test('company decisions: reasons are required for reject and suspend, and every wrapper honours the record version', async () => {
  const t = world('pending');
  await assert.rejects(t.companies.reject('c1', '   ', 'adm'), (e: unknown) => status(e) === 400);
  assert.equal(t.api.data['companies']![0].status, 'pending');

  const stale = (from: 'pending' | 'approved' | 'suspended' | 'rejected') => {
    const w = world(from);
    w.api.data['companies']![0].updatedAt = 'v2';
    return w;
  };
  await assert.rejects(stale('pending').companies.approve('c1', 'adm', '', 'v1'), (e: unknown) => status(e) === 409);
  await assert.rejects(stale('pending').companies.reject('c1', 'No', 'adm', 'v1'), (e: unknown) => status(e) === 409);
  await assert.rejects(stale('approved').companies.suspend('c1', 'No', 'adm', 'v1'), (e: unknown) => status(e) === 409);
  await assert.rejects(stale('suspended').companies.reinstate('c1', 'adm', 'v1'), (e: unknown) => status(e) === 409);
  await assert.rejects(stale('rejected').companies.reopen('c1', 'adm', 'v1'), (e: unknown) => status(e) === 409);
  const fresh = stale('suspended');
  assert.equal((await fresh.companies.reinstate('c1', 'adm', 'v2')).status, 'approved');
});

test('company decisions: only the signed-in, active administrator may decide; a claimed id never counts', async () => {
  for (const actor of [owner({ id: 'o9', firebaseUid: 'fb9', status: 'active' }), user({ id: 'cu', firebaseUid: 'fbcu', role: 'customer' }), admin()]) {
    const t = world('pending', actor);
    if (actor.role === 'admin') {
      await assert.rejects(t.companies.approve('c1', 'someone-else'), (e: unknown) => status(e) === 403, 'a claimed id that is not the session');
      t.api.data['users']![0].status = 'suspended'; // the admin account was suspended after signing in
      await assert.rejects(t.companies.approve('c1', 'adm'), (e: unknown) => status(e) === 403, 'a suspended admin');
    } else {
      t.api.data['users']!.push(actor);
      await assert.rejects(t.companies.approve('c1', actor.id), (e: unknown) => status(e) === 403, actor.role);
    }
    assert.equal(t.api.data['companies']![0].status, 'pending');
  }
  const signedOut = build(null);
  signedOut.api.data['companies']!.push(company({ status: 'pending' }));
  await assert.rejects(signedOut.companies.approve('c1'), (e: unknown) => status(e) === 401);
});

test('the contract exposes approve, reject, suspend, reinstate and reopen, and refuses "needs correction"', async () => {
  const t = world('pending');
  for (const m of ['approve', 'reject', 'suspend', 'reinstate', 'reopen', 'requestCorrection'] as const) assert.equal(typeof t.companies[m], 'function', m);
  await assert.rejects(t.companies.requestCorrection('c1', 'Fix the logo', 'adm'), (e: unknown) => status(e) === 501);
});

// ---------- COMP-07 / SEC-01: status and ownership in service operations ----------
test('profile edits: only an approved company, only its own, never a status or ownership field', async () => {
  for (const s of ['pending', 'rejected', 'suspended'] as const) {
    const me = owner({ status: s === 'pending' ? 'pending' : 'active' });
    const t = build(sessionOf(me));
    t.api.data['users']!.push(me);
    t.api.data['companies']!.push(company({ status: s }));
    await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }), (e: unknown) => status(e) === 403, `${s} company`);
  }
  const me = owner();
  const t = build(sessionOf(me));
  t.api.data['users']!.push(me);
  t.api.data['companies']!.push(company({ status: 'approved' }), company({ id: 'c2', ownerUserId: 'other', ownerFirebaseUid: 'fbx', slug: 'other', status: 'approved' }));
  assert.equal((await t.companies.updateOwnProfile('c1', { tagline: 'Fine' })).tagline, 'Fine');
  await assert.rejects(t.companies.updateOwnProfile('c2', { tagline: 'Mine now' }), (e: unknown) => status(e) === 403, 'another company');
  for (const bad of [{ status: 'approved' }, { ownerUserId: 'u2' }, { serviceCategoryId: '8' }, { rating: 5 }, { featured: true }, { companyType: 'service_provider' }]) {
    await assert.rejects(t.companies.updateOwnProfile('c1', bad as never), (e: unknown) => status(e) === 403, JSON.stringify(bad));
  }
  assert.equal(t.api.data['companies']![1].tagline ?? '', '', 'the other company is untouched');
});

test('role escalation and impersonation through the profile are refused', async () => {
  const me = user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' });
  const t = build(sessionOf(me));
  t.api.data['users']!.push(me, admin());
  for (const bad of [{ role: 'admin' }, { status: 'active' }, { companyId: 'c1' }, { serviceCategoryId: '8' }, { firebaseUid: 'fba' }, { email: 'adm@x.test' }]) {
    await assert.rejects(t.users.updateProfile('cust', bad as never), (e: unknown) => status(e) === 403, JSON.stringify(bad));
  }
  await assert.rejects(t.users.updateProfile('adm', { name: 'Hacked' }), (e: unknown) => status(e) === 403, 'another account');
  await assert.rejects(t.users.setStatus('cust', 'suspended', 'x'), (e: unknown) => status(e) === 403, 'a customer cannot decide');
  assert.equal(t.api.data['users']![0].role, 'customer');
});

// ---------- AUTH-10: category access for all eight categories ----------
test('category access: a provider reaches exactly its own category, for each of the eight', async () => {
  assert.equal(SERVICE_CATEGORY_SLUGS.length, 8);
  const rows = SERVICE_CATEGORY_SLUGS.map((slug) => FULL_CATALOG.find((c) => c.slug === slug)!);
  for (const [i, slug] of SERVICE_CATEGORY_SLUGS.entries()) {
    const id = rows[i].id;
    const me = user({ id: 'p1', firebaseUid: 'fbp', role: 'service_provider', status: 'active', companyId: 'c1', serviceCategoryId: id });
    const t = build(sessionOf(me));
    t.api.data['users']!.push(me);
    t.api.data['companies']!.push(company({ ownerUserId: 'p1', ownerFirebaseUid: 'fbp', companyType: 'service_provider', serviceCategoryId: id, equipmentActivity: null, status: 'approved' }));
    t.setCategories?.(FULL_CATALOG as never);
    for (const other of SERVICE_CATEGORY_SLUGS) assert.equal(await t.authz.hasCategory([other]), other === slug, `${slug} vs ${other}`);
    assert.equal(await t.authz.hasCategory([...SERVICE_CATEGORY_SLUGS]), true);
    assert.equal(await t.authz.hasRole(['company']), false, 'a provider is not a company');
    assert.equal(await t.authz.can('delivery:manage-own'), slug === 'delivery', 'Delivery is a category, not a role');
  }
});

test('category manipulation: the company record decides, an unapproved or non-provider account gets no category', async () => {
  const mk = (over: { user?: Parameters<typeof user>[0]; co?: Parameters<typeof company>[0] }) => {
    const me = user({ id: 'p1', firebaseUid: 'fbp', role: 'service_provider', status: 'active', companyId: 'c1', serviceCategoryId: 'c8', ...over.user });
    const t = build(sessionOf(me));
    t.api.data['users']!.push(me);
    t.api.data['companies']!.push(company({ ownerUserId: 'p1', ownerFirebaseUid: 'fbp', companyType: 'service_provider', serviceCategoryId: 'c2', equipmentActivity: null, status: 'approved', ...over.co }));
    t.setCategories?.(FULL_CATALOG as never);
    return t;
  };
  const tampered = mk({}); // the profile claims Delivery (c8), the company says Food (c2)
  assert.equal(await tampered.authz.hasCategory(['delivery']), false);
  assert.equal(await tampered.authz.hasCategory(['food-catering']), true);
  assert.equal(await mk({ co: { status: 'pending' } }).authz.hasCategory(['food-catering']), false, 'pending');
  assert.equal(await mk({ co: { status: 'suspended' } }).authz.hasCategory(['food-catering']), false, 'suspended company, active person');
  assert.equal(await mk({ co: { status: 'rejected' } }).authz.hasCategory(['food-catering']), false, 'rejected');
  assert.equal(await mk({ user: { status: 'suspended' } }).authz.hasCategory(['food-catering']), false, 'suspended person');
  // a customer with a category id on the profile is still a customer
  const cust = user({ id: 'cu', firebaseUid: 'fbcu', role: 'customer', serviceCategoryId: 'c8' });
  const t = build(sessionOf(cust));
  t.api.data['users']!.push(cust);
  t.setCategories?.(FULL_CATALOG as never);
  assert.equal(await t.authz.hasCategory(['delivery']), false);
  assert.equal((await t.authz.context()).serviceCategorySlug, null);
  // the category row is missing (Delivery before CAT-03): no category, never another one
  const orphan = mk({ user: { serviceCategoryId: 'c8' }, co: { serviceCategoryId: 'c8' } });
  orphan.setCategories?.(FULL_CATALOG.filter((c) => c.slug !== 'delivery') as never);
  assert.equal(await orphan.authz.hasCategory(['delivery']), false);
  assert.equal(await orphan.authz.hasCategory(['transport-delivery-setup']), false, 'never substituted');
});

// ---------- API failures and stale permissions ----------
test('API failure: the account is not confirmed, so nothing is allowed and nothing is guessed', async () => {
  const me = owner();
  const t = build(sessionOf(me));
  t.api.data['users']!.push(me);
  t.api.data['companies']!.push(company({ status: 'approved' }));
  assert.equal(await t.authz.can('company:manage-own'), true);
  t.api.failWith = new ApiError(0, 'offline');
  assert.equal((await t.authz.context()).authenticated, false, 'company cannot be confirmed');
  assert.equal(await t.authz.ownsCompany('c1'), false);
  assert.equal(await t.authz.aiContext(), null);
  await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }));
});

test('stale permissions: a suspension made after sign in applies to the next check and to the AI', async () => {
  const me = owner();
  const t = build(sessionOf(me));
  t.api.data['users']!.push(me);
  t.api.data['companies']!.push(company({ status: 'approved' }));
  assert.ok(await t.authz.aiContext());
  t.api.data['companies']![0].status = 'suspended'; // the owner account is still "active"
  assert.equal(await t.authz.aiContext(), null, 'a suspended business has no assistant');
  assert.equal(await t.authz.can('product:manage-own'), false);
  assert.equal(await t.authz.ownsCompany('c1'), false);
  assert.equal((await t.authz.context()).status, 'suspended');
});

// ---------- AUTH-08: navigation reflects role and status ----------
function navbar(me: Partial<AppUser> | null, opts: { effective?: AppUser['status'] | null; verified?: boolean; awaiting?: boolean } = {}) {
  const u = me && ({ id: '1', firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', status: 'active', statusReason: '', companyId: null, serviceCategoryId: null, emailVerified: true, ...me } as AppUser);
  const auth = {
    ready: signal(true), user: signal(u), firebaseUser: signal(u ? { uid: 'f', email: 'a@b.co', emailVerified: opts.verified ?? true } : null),
    effectiveStatus: () => (u ? opts.effective ?? u.status : null), isAwaitingApproval: () => opts.awaiting ?? false, lockedAccount: signal(null),
  };
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: Router, useValue: { events: new Subject() } },
      { provide: BiometricService, useValue: { canLock: () => false } },
      { provide: CartService, useValue: { count: signal(3) } },
    ],
  });
  return runInInjectionContext(injector, () => new NavbarComponent());
}
const urls = (c: NavbarComponent) => c.menu().map((m) => m.url);

test('navigation: the cart (with its item count) is shown to guests and customers only', () => {
  assert.equal(navbar(null).showCart(), true, 'a guest has a cart');
  assert.equal(navbar({ role: 'customer' }).showCart(), true);
  for (const role of ['admin', 'company', 'service_provider'] as const) assert.equal(navbar({ role }).showCart(), false, role);
  assert.equal(navbar(null).cartCount(), 3);
});

test('navigation: each role sees its own links and nothing of another role', () => {
  assert.deepEqual(navbar(null).menu(), []);
  assert.deepEqual(urls(navbar({ role: 'customer' })), ['/account', '/account/addresses', '/products/wishlist', '/account/reviews', '/account/deposits', '/cart/orders', '/rentals', '/services/my-bookings', '/account/notifications']);
  assert.ok(urls(navbar({ role: 'admin' })).includes('/dashboard/admin/companies'));
  assert.ok(!urls(navbar({ role: 'customer' })).some((u) => u.startsWith('/dashboard')));
  assert.ok(urls(navbar({ role: 'company' }, { effective: 'active' })).includes('/dashboard/company'));
  assert.ok(!urls(navbar({ role: 'company' })).some((u) => u.startsWith('/dashboard/admin')));
  for (const slug of SERVICE_CATEGORY_SLUGS) {
    const provider = urls(navbar({ role: 'service_provider', serviceCategoryId: slug }, { effective: 'active' }));
    assert.ok(provider.includes('/dashboard/service-provider'), slug);
    assert.ok(!provider.includes('/dashboard/company') && !provider.includes('/dashboard/admin'), slug);
  }
});

test('navigation: pending, rejected and suspended businesses only see their status page; the note says why', () => {
  const expected = { pending: 'Waiting for approval', rejected: 'Application not approved', suspended: 'Business suspended' } as const;
  for (const [s, note] of Object.entries(expected)) {
    const c = navbar({ role: 'company', status: 'active' }, { effective: s as AppUser['status'], awaiting: true });
    assert.deepEqual(urls(c), ['/auth/pending', '/account'], s);
    assert.equal(c.statusNote(), note, s);
  }
  assert.equal(navbar({ role: 'company' }, { effective: 'active' }).statusNote(), '');
});

test('landing: a business whose company was suspended goes to its status page, not to a dashboard', () => {
  const u = { id: '1', firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', role: 'company', status: 'suspended', statusReason: '', companyId: 'c', serviceCategoryId: null, emailVerified: true } as AppUser;
  assert.equal(landingUrl(u, '/dashboard/company'), '/auth/pending');
});

// ---------- fail closed: sensitive writes never use stale permissions ----------
test('requireFresh: signed out, unconfirmable, suspended and unpermitted all throw; a confirmed account returns its own context', async () => {
  const me = owner();
  const t = build(sessionOf(me));
  t.api.data['users']!.push(me);
  t.api.data['companies']!.push(company({ status: 'approved' }));
  const ctx = await t.authz.requireFresh('product:manage-own');
  assert.equal(ctx.companyId, 'c1');
  await assert.rejects(t.authz.requireFresh('admin:review-companies'), (e: unknown) => status(e) === 403, 'a company may not review');

  t.api.data['companies']![0].status = 'suspended'; // the cached session still says active
  await assert.rejects(t.authz.requireFresh('product:manage-own'), (e: unknown) => status(e) === 403, 'suspended business');
  t.api.data['companies']![0].status = 'approved';
  t.api.failWith = new ApiError(0, 'offline');
  await assert.rejects(t.authz.requireFresh('product:manage-own'), (e: unknown) => status(e) === 403, 'API unreachable');
  t.api.failWith = null;
  t.api.data['users']![0].firebaseUid = 'someone-else';
  await assert.rejects(t.authz.requireFresh('product:manage-own'), (e: unknown) => status(e) === 403, 'reassigned account');
  assert.equal((await build(null).authz.context()).authenticated, false);
  await assert.rejects(build(null).authz.requireFresh('catalog:browse'), (e: unknown) => status(e) === 403, 'signed out');
});

test('sensitive writes fail closed during an API outage and on a suspension the session has not seen yet', async () => {
  const me = owner();
  const t = build(sessionOf(me)); // the cached session says "active" and "verified recently"
  t.api.data['users']!.push(me, admin());
  t.api.data['companies']!.push(company({ status: 'approved' }));
  t.api.failWith = new ApiError(0, 'offline');
  await assert.rejects(t.users.updateProfile('u2', { name: 'New' }), 'own profile');
  await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }), 'company profile');
  await assert.rejects(t.users.setAddresses('u2', []), 'addresses');
  const adm = build(sessionOf(admin()));
  adm.api.data['users']!.push(admin(), owner());
  adm.api.data['companies']!.push(company({ status: 'pending' }));
  adm.api.failWith = new ApiError(0, 'offline');
  await assert.rejects(adm.companies.approve('c1', 'adm'), 'admin decision');
  await assert.rejects(adm.users.setStatus('u2', 'suspended', 'x', 'adm'), 'admin user decision');
  adm.api.failWith = null;
  assert.equal(adm.api.data['companies']![0].status, 'pending', 'nothing was written');
  assert.equal(t.api.data['users']![0].name, 'A', 'nothing was written');

  // suspended in the API, still "active" in the cached session
  t.api.failWith = null;
  t.api.data['users']![0].status = 'suspended';
  await assert.rejects(t.users.updateProfile('u2', { name: 'New' }), (e: unknown) => status(e) === 403, 'suspended account');
  assert.equal(t.api.data['users']![0].name, 'A');
  // and an account that is fine can still write
  t.api.data['users']![0].status = 'active';
  assert.equal((await t.users.updateProfile('u2', { name: 'Fine' })).name, 'Fine');
});
