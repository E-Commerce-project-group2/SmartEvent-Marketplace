// AuthService tests against an IN-MEMORY stand-in for Firebase Authentication and for MockAPI (see fakes/).
//
// What this proves: how AuthService reacts when Firebase and the API answer in various ways (registration, rollback,
// login, logout, session restore, verification, reset, re-authentication, bad profiles).
// What this does NOT prove: that real Firebase behaves like the fake. Firebase integration is NOT verified by these
// tests; it needs the real Firebase project in a browser (docs/AUTHORIZATION.md, "Firebase verification").
import '@angular/compiler';
import { Injector, NgZone, runInInjectionContext } from '@angular/core';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, MockApiService } from '../../data/mock-api.service';
import { CompanyService } from '../../data/company.service';
import { UserService } from '../../data/user.service';
import { NotificationService } from '../../data/notification.service';
import { CategoryService } from '../../services/category.service';
import { AuthFailure, AuthService } from '../auth.service';
import type { RegisterInput } from '../auth.service';
import { BIZ, CATEGORIES, FULL_CATALOG, FakeApi, WITHOUT_DELIVERY, company, companyInput, customerInput, providerInput, user } from './support';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';
import { fb } from './fakes/firebase-auth';

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: new MemStorage(), configurable: true, writable: true });

beforeEach(() => {
  fb.reset();
  (globalThis as any).localStorage.clear();
  (globalThis as any).sessionStorage.clear();
});

/** Builds the real AuthService around the in-memory Firebase and API. Call after seeding the fake Firebase. */
async function boot(catalog: readonly unknown[] = CATEGORIES, notify: (...a: unknown[]) => Promise<boolean> = async () => true) {
  const api = new FakeApi();
  const notices: unknown[][] = [];
  const injector = Injector.create({
    providers: [
      { provide: NgZone, useValue: { run: (fn: () => unknown) => fn() } },
      { provide: MockApiService, useValue: api },
      { provide: NotificationService, useValue: { accountDecision: async () => {}, companyDecision: async () => {}, notifyRole: async (...a: unknown[]) => { notices.push(a); return notify(...a); } } },
      { provide: CategoryService, useValue: { list: async () => catalog } },
      { provide: UserService, useClass: UserService, deps: [] },
      { provide: CompanyService, useClass: CompanyService, deps: [] },
      { provide: AuthService, useClass: AuthService, deps: [] },
    ],
  });
  const get = <T>(t: new (...a: any[]) => T): T => runInInjectionContext(injector, () => injector.get(t));
  const auth = get(AuthService);
  return { api, auth, users: get(UserService), notices };
}

/** A Firebase account plus its profile in the fake API (what registration leaves behind). */
function seed(api: FakeApi, email: string, profile: Partial<Parameters<typeof user>[0]> | null = {}, opts: { password?: string; emailVerified?: boolean; providers?: string[] } = {}) {
  const acc = fb.addAccount(email, opts.password ?? 'Passw0rd!', { emailVerified: opts.emailVerified, providers: opts.providers });
  if (profile) api.data['users']!.push(user({ id: `p-${acc.uid}`, firebaseUid: acc.uid, email, ...profile }));
  return acc;
}

const failure = (code: string) => (e: unknown) => e instanceof AuthFailure && e.code === code;
const customer: RegisterInput = customerInput();
const seller = (extra: Record<string, unknown> = {}): RegisterInput => companyInput('rent', { specializationCategoryIds: [], ...extra });

// ---------- registration ----------
test('register a customer: Firebase account, profile, verification email, signed in', async () => {
  const { api, auth } = await boot();
  const me = await auth.register(customer);
  assert.equal(me.role, 'customer');
  assert.equal(me.status, 'active');
  assert.equal(auth.user()?.id, me.id);
  const row = api.data['users']!.find((u) => u.id === me.id);
  assert.equal(row.firebaseUid, fb.accounts.get('cara@x.test')!.uid);
  assert.equal(row.emailVerified, false);
  assert.deepEqual(fb.log.filter((l) => l.startsWith('sendVerification')), ['sendVerification:cara@x.test']);
  assert.equal(api.data['companies']!.length, 0);
});

test('register a company: pending account and pending company, linked to each other and to the Firebase uid', async () => {
  const { api, auth } = await boot();
  const me = await auth.register(seller());
  const co = api.data['companies']![0];
  assert.equal(me.status, 'pending');
  assert.equal(co.status, 'pending');
  assert.equal(co.ownerUserId, me.id);
  assert.equal(co.ownerFirebaseUid, fb.accounts.get('seller@x.test')!.uid);
  assert.equal(me.companyId, co.id);
  assert.equal(co.companyType, 'equipment_company');
  assert.equal(co.equipmentActivity, 'rent');
  assert.equal(auth.isAwaitingApproval(), true);
});

test('register a service provider in every one of the eight categories', async () => {
  for (const slug of SERVICE_CATEGORY_SLUGS) {
    fb.reset();
    const { api, auth, notices } = await boot(FULL_CATALOG);
    const me = await auth.register(providerInput(slug));
    const row = FULL_CATALOG.find((c) => c.slug === slug)!;
    const co = api.data['companies']![0];
    assert.equal(me.role, 'service_provider', slug);
    assert.equal(me.status, 'pending', slug);
    assert.equal(me.serviceCategoryId, row.id, slug);
    assert.equal(co.serviceCategoryId, row.id, slug);
    assert.equal(co.companyType, 'service_provider', slug);
    assert.equal(co.equipmentActivity, null, slug);
    assert.equal(co.status, 'pending', slug);
    assert.deepEqual(co.serviceAreas, ['Amman', 'Zarqa'], slug);
    assert.equal(co.serviceScope, 'Weddings and conferences in Amman', slug);
    assert.ok(Object.keys(co.categoryProfile).length >= 2, slug);
    assert.equal(co.contact.email, 'biz@x.test', 'the business email, not the owner email');
    assert.equal(notices.length, 1, slug);
  }
});

test('register a service provider: only a valid category of the eight is accepted', async () => {
  // missing, empty, unknown id, a slug that is not one of the eight, an inactive row
  for (const bad of [undefined, '', '999', '9', '10']) {
    const { auth } = await boot();
    await assert.rejects(auth.register(providerInput('venue-space-booking', CATEGORIES as never, { serviceCategoryId: bad, categoryAnswers: {} })), failure('auth/invalid-category'), String(bad));
    assert.equal(fb.accounts.size, 0, `no Firebase account for category ${String(bad)}`);
    fb.reset();
  }
});

test('Delivery is not in the API yet: registering it fails clearly, creates nothing, and never falls back to category 7', async () => {
  const { api, auth, notices } = await boot(WITHOUT_DELIVERY);
  await assert.rejects(auth.register(providerInput('delivery', FULL_CATALOG)), failure('auth/invalid-category'));
  await assert.rejects(auth.register(providerInput('delivery', FULL_CATALOG, { serviceCategoryId: 'c7' })), (e: unknown) => e instanceof AuthFailure && e.issues.length > 0);
  assert.equal(fb.accounts.size, 0);
  assert.equal(api.data['users']!.length, 0);
  assert.equal(api.data['companies']!.length, 0);
  assert.equal(notices.length, 0);
  // once CAT-03 adds the row, the same request works with no code change
  const live = await boot(FULL_CATALOG);
  const me = await live.auth.register(providerInput('delivery'));
  assert.equal(me.serviceCategoryId, 'c8');
});

test('register refuses an administrator, or a seller without company data, before touching Firebase', async () => {
  const { auth } = await boot();
  await assert.rejects(auth.register({ ...customer, accountType: 'admin' as never }), failure('auth/invalid-account-type'));
  await assert.rejects(auth.register({ ...customer, accountType: 'delivery' as never }), failure('auth/invalid-account-type'));
  await assert.rejects(auth.register({ ...seller(), company: undefined }), failure('auth/missing-company'));
  await assert.rejects(auth.register(seller({ equipmentActivity: undefined })), failure('auth/invalid-registration')); // sell, rent or both is required
  assert.equal(fb.accounts.size, 0);
});

test('duplicate registration: an email that already has a profile or a Firebase login is refused', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', {});
  await assert.rejects(auth.register(customer), failure('auth/email-already-in-use'));
  assert.equal(api.data['users']!.length, 1);
  assert.equal(fb.log.some((l) => l.startsWith('createUser')), false, 'the profile check happens first');

  fb.addAccount('orphan@x.test', 'Passw0rd!'); // a login with no profile
  await assert.rejects(auth.register({ ...customer, email: 'orphan@x.test' }), failure('auth/email-already-in-use'));
  assert.equal(api.data['users']!.length, 1, 'no profile is created for someone else\'s login');
});

test('registration that fails half way leaves nothing behind (company, profile and Firebase account removed)', async () => {
  const steps: [string, (r: string, op: string) => ApiError | null][] = [
    ['company create fails', (r, op) => (r === 'companies' && op === 'create' ? new ApiError(500, 'down') : null)],
    ['profile create fails', (r, op) => (r === 'users' && op === 'create' ? new ApiError(500, 'down') : null)],
    ['linking company to profile fails', (r, op) => (r === 'users' && op === 'update' ? new ApiError(500, 'down') : null)],
  ];
  for (const [label, failOn] of steps) {
    fb.reset();
    const { api, auth } = await boot();
    api.failOn = failOn;
    await assert.rejects(auth.register(seller()), (e: unknown) => e instanceof AuthFailure, label);
    api.failOn = null;
    assert.equal(api.data['users']!.length, 0, `${label}: no profile`);
    assert.equal(api.data['companies']!.length, 0, `${label}: no company`);
    assert.equal(fb.accounts.size, 0, `${label}: no Firebase account`);
    assert.equal(auth.user(), null, `${label}: not signed in`);
    assert.ok(fb.log.some((l) => l.startsWith('deleteUser')), `${label}: Firebase account deleted`);
  }
});

test('Firebase registration failure creates no profile', async () => {
  const { api, auth } = await boot();
  fb.fail['createUser'] = 'auth/weak-password';
  await assert.rejects(auth.register(customer), failure('auth/weak-password'));
  assert.equal(api.data['users']!.length, 0);
});

// ---------- Phase 02: complete registration ----------
test('customer: optional picture and first address are saved, with exactly one default; no company, no admin notice', async () => {
  const { api, auth, notices } = await boot(FULL_CATALOG);
  const me = await auth.register(customerInput({ avatar: 'https://img.example/me.png', address: { line1: '5 Queen Rania St', city: 'Amman', governorate: 'Amman' } }));
  const row = api.data['users']!.find((u) => u.id === me.id);
  assert.equal(row.avatar, 'https://img.example/me.png');
  assert.equal(row.addresses.length, 1);
  assert.equal(row.addresses[0].isDefault, true);
  assert.equal(row.addresses[0].recipientName, 'Cara Doe');
  assert.equal(row.status, 'active', 'a customer needs no company approval');
  assert.equal(api.data['companies']!.length, 0);
  assert.equal(notices.length, 0);
});

test('equipment company: Sale, Rental and Both are stored as the activity, with equipment business type and specialisations', async () => {
  for (const activity of ['sale', 'rent', 'both'] as const) {
    fb.reset();
    const { api, auth } = await boot(FULL_CATALOG);
    const me = await auth.register(companyInput(activity));
    const co = api.data['companies']![0];
    assert.equal(co.equipmentActivity, activity);
    assert.deepEqual(co.businessTypes, ['equipment']);
    assert.equal(co.serviceCategoryId, null, 'no service category');
    assert.deepEqual(co.specializationCategoryIds, ['p1']);
    assert.equal(co.status, 'pending');
    assert.equal(me.serviceCategoryId, null);
    assert.equal(co.logo, 'https://img.example/logo.png');
    assert.equal(co.address.line1, '12 Rainbow Street');
    assert.equal(co.address.city, 'Amman');
    assert.equal(co.contact.phone, '+96261234567');
    assert.equal(api.data['users']!.find((u) => u.id === me.id).phone, '+962790000000', 'the owner phone stays on the owner');
  }
});

test('a business application notifies the administrators once, and only after everything was created', async () => {
  const { api, auth, notices } = await boot(FULL_CATALOG);
  await auth.register(companyInput('sale'));
  await Promise.resolve(); await Promise.resolve();
  assert.equal(notices.length, 1);
  const [role, type, title, message, link, ref] = notices[0]!;
  assert.equal(role, 'admin');
  assert.equal(type, 'account_review');
  assert.equal(title, 'New business application');
  assert.match(String(message), /Royal Chairs/);
  assert.equal(link, '/dashboard/admin/companies');
  assert.deepEqual(ref, { type: 'company', refId: api.data['companies']![0].id });
});

test('a failing or missing notification never undoes a finished registration', async () => {
  for (const notify of [async () => false, async () => { throw new Error('notifications down'); }]) {
    fb.reset();
    const { api, auth } = await boot(FULL_CATALOG, notify as never);
    const me = await auth.register(companyInput('rent'));
    assert.equal(auth.user()?.id, me.id);
    assert.equal(api.data['companies']!.length, 1);
    assert.equal(fb.accounts.size, 1);
  }
});

test('duplicate submission: a second request while the first runs is refused, and one account exists', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  const [first, second] = await Promise.allSettled([auth.register(companyInput('both')), auth.register(companyInput('both'))]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'rejected');
  assert.equal((second as PromiseRejectedResult).reason.code, 'auth/registration-in-progress');
  assert.equal(fb.accounts.size, 1);
  assert.equal(api.data['users']!.length, 1);
  assert.equal(api.data['companies']!.length, 1);
  // after it finished the guard is released: the same email is now a normal conflict, not a second account
  await assert.rejects(auth.register(companyInput('both')), failure('auth/email-already-in-use'));
  assert.equal(api.data['companies']!.length, 1);
});

test('email conflicts: another account email, the same email in other letter case, and a Firebase-only login', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  seed(api, 'taken@x.test', { id: 'u9' });
  await assert.rejects(auth.register(customerInput({ email: 'TAKEN@x.test' })), failure('auth/email-already-in-use'));
  fb.addAccount('fbonly@x.test', 'Passw0rd!');
  await assert.rejects(auth.register(customerInput({ email: 'fbonly@x.test' })), failure('auth/email-already-in-use'));
  assert.equal(api.data['users']!.length, 1, 'no profile was created for either email');
  assert.equal(api.data['companies']!.length, 0);
});

test('a registration never takes over or changes an existing company', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  api.data['companies']!.push(company({ id: 'c-old', ownerUserId: 'u-old', ownerFirebaseUid: 'fb-old', name: 'Royal Chairs', slug: 'royal-chairs' }));
  const before = JSON.stringify(api.data['companies']![0]);
  const me = await auth.register(companyInput('rent'));
  assert.equal(JSON.stringify(api.data['companies']![0]), before, 'the old company is untouched');
  const mine = api.data['companies']!.find((c) => c.id === me.companyId)!;
  assert.notEqual(mine.id, 'c-old');
  assert.equal(mine.ownerUserId, me.id);
  assert.equal(mine.slug, 'royal-chairs-2', 'a unique address, not an overwrite');
});

test('manipulated requests are refused before Firebase: role, status, owner, company id, category rules', async () => {
  const attempts: RegisterInput[] = [
    { ...customerInput(), status: 'active', role: 'admin' } as never,
    { ...customerInput(), companyId: 'c1' } as never,
    { ...companyInput('rent'), status: 'active' } as never,
    companyInput('rent', { status: 'approved' }),
    companyInput('rent', { ownerUserId: 'u1', ownerFirebaseUid: 'x' }),
    companyInput('rent', { serviceCategoryId: 'c1' }),
    { ...customerInput(), company: companyInput('rent').company } as never,
    providerInput('venue-space-booking', FULL_CATALOG, { equipmentActivity: 'sale' }),
  ];
  for (const [i, req] of attempts.entries()) {
    const { api, auth } = await boot(FULL_CATALOG);
    await assert.rejects(auth.register(req), (e: unknown) => e instanceof AuthFailure && e.issues.length > 0, `attempt ${i}`);
    assert.equal(fb.accounts.size, 0, `attempt ${i}: no Firebase account`);
    assert.equal(api.data['users']!.length + api.data['companies']!.length, 0, `attempt ${i}: nothing written`);
    fb.reset();
  }
});

test('the role and status come from the account type: a customer is active, a business is pending, nobody is admin', async () => {
  const c = await boot(FULL_CATALOG);
  assert.deepEqual([(await c.auth.register(customerInput())).role, c.auth.user()?.status], ['customer', 'active']);
  fb.reset();
  const co = await boot(FULL_CATALOG);
  assert.deepEqual([(await co.auth.register(companyInput('both'))).role, co.auth.user()?.status], ['company', 'pending']);
  fb.reset();
  const sp = await boot(FULL_CATALOG);
  assert.deepEqual([(await sp.auth.register(providerInput('food-catering'))).role, sp.auth.user()?.status], ['service_provider', 'pending']);
  assert.ok(!['admin'].includes(sp.api.data['users']![0].role));
});

test('partial failures are rolled back for every business step, and the same request works again afterwards', async () => {
  const stages: [string, (r: string, op: string) => ApiError | null][] = [
    ['profile', (r, op) => (r === 'users' && op === 'create' ? new ApiError(500, 'down') : null)],
    ['company', (r, op) => (r === 'companies' && op === 'create' ? new ApiError(500, 'down') : null)],
    ['link', (r, op) => (r === 'users' && op === 'update' ? new ApiError(500, 'down') : null)],
  ];
  for (const request of [companyInput('sale'), providerInput('photography-media')]) {
    for (const [label, failOn] of stages) {
      fb.reset();
      const { api, auth, notices } = await boot(FULL_CATALOG);
      api.failOn = failOn;
      await assert.rejects(auth.register(request), (e: unknown) => e instanceof AuthFailure, label);
      assert.equal(auth.user(), null, `${label}: not signed in, no success claimed`);
      assert.equal(fb.accounts.size, 0, `${label}: Firebase account removed`);
      assert.equal(api.data['users']!.length + api.data['companies']!.length, 0, `${label}: nothing left`);
      assert.equal(notices.length, 0, `${label}: admins are not told about an application that failed`);
      api.failOn = null; // the API is back: a retry is a clean, single registration
      const me = await auth.register(request);
      assert.equal(auth.user()?.id, me.id);
      assert.equal(api.data['users']!.length, 1);
      assert.equal(api.data['companies']!.length, 1);
      assert.equal(fb.accounts.size, 1);
    }
  }
});

test('cleanup that itself fails does not hide the original error or crash', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  api.failOn = (r, op) => (r === 'companies' && (op === 'create' || op === 'remove') ? new ApiError(500, 'down') : null);
  await assert.rejects(auth.register(companyInput('rent')), (e: unknown) => e instanceof AuthFailure);
  assert.equal(auth.user(), null);
});

test('no password, token or biometric value is written to the API or to browser storage', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  await auth.register(companyInput('rent'));
  const dump = JSON.stringify(api.data) + JSON.stringify([...(globalThis as any).localStorage.m ?? []]) + JSON.stringify([...(globalThis as any).sessionStorage.m ?? []]);
  assert.ok(!dump.includes('Passw0rd!'), 'the password is nowhere');
  assert.ok(!/idToken|refreshToken|descriptor|fingerprint/i.test(dump));
});

test('after registering, protected access waits for email verification (separate from approval)', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  await auth.register(companyInput('rent'));
  assert.equal(auth.needsEmailVerification(), true);
  assert.equal(auth.isAwaitingApproval(), true);
  assert.equal(auth.user()?.status, 'pending');
  const acc = fb.accounts.get('seller@x.test')!;
  assert.equal(await auth.refreshEmailVerification(), false);
  assert.equal(auth.needsEmailVerification(), true);
  acc.emailVerified = true; // the person clicked the link
  assert.equal(await auth.refreshEmailVerification(), true);
  assert.equal(auth.needsEmailVerification(), false);
  assert.equal(auth.user()?.status, 'pending', 'verification does not approve the business');
  assert.equal(api.data['companies']![0].status, 'pending');
});

test('a business cannot approve itself through the services', async () => {
  const { api, auth } = await boot(FULL_CATALOG);
  const me = await auth.register(companyInput('rent'));
  const users = (auth as any).users as UserService;
  const companies = (auth as any).companies as CompanyService;
  await assert.rejects(users.setStatus(me.id, 'active', ''), (e: unknown) => e instanceof Error);
  await assert.rejects(companies.approve(me.companyId!), (e: unknown) => e instanceof Error);
  assert.equal(api.data['companies']![0].status, 'pending');
  assert.equal(api.data['users']!.find((u) => u.id === me.id).status, 'pending');
});

// ---------- login / logout ----------
test('sign in with the right password loads the role and status from the API', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', { role: 'customer' });
  const me = await auth.signIn('cara@x.test', 'Passw0rd!');
  assert.equal(me.role, 'customer');
  assert.equal(auth.isLoggedIn(), true);
  assert.equal(auth.hasRole(['customer']), true);
  assert.equal(auth.hasRole(['admin']), false);
});

test('wrong password and unknown email give the same answer (no account enumeration)', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', {});
  const wrong = await auth.signIn('cara@x.test', 'nope').catch((e: AuthFailure) => e);
  const unknown = await auth.signIn('ghost@x.test', 'nope').catch((e: AuthFailure) => e);
  assert.ok(wrong instanceof AuthFailure && unknown instanceof AuthFailure);
  assert.equal(wrong.message, unknown.message);
  assert.equal(auth.user(), null);
});

test('suspended and rejected accounts are signed out again; a rejected seller may read the decision', async () => {
  const { api, auth } = await boot();
  seed(api, 's@x.test', { status: 'suspended', statusReason: 'Abuse' });
  await assert.rejects(auth.signIn('s@x.test', 'Passw0rd!'), (e: AuthFailure) => e.code === 'auth/suspended' && e.message.includes('Abuse'));
  assert.equal(auth.user(), null);
  assert.ok(fb.log.includes('signOut'));

  seed(api, 'r@x.test', { status: 'rejected', statusReason: 'No licence' });
  await assert.rejects(auth.signIn('r@x.test', 'Passw0rd!'), failure('auth/rejected'));
  assert.equal(auth.user(), null);

  const acc = seed(api, 'seller@x.test', { id: 'u7', role: 'company', status: 'rejected', statusReason: 'No licence', companyId: 'c7' });
  api.data['companies']!.push(company({ id: 'c7', ownerUserId: 'u7', ownerFirebaseUid: acc.uid, status: 'rejected' }));
  api.data['users']!.find((u) => u.email === 'seller@x.test').id = 'u7';
  const me = await auth.signIn('seller@x.test', 'Passw0rd!');
  assert.equal(me.status, 'rejected');
  assert.equal(auth.isRejected(), true);
  assert.equal(auth.isAwaitingApproval(), true, 'routed to the status page');
  assert.equal(auth.hasRole(['company']), false, 'no role-protected page');
});

test('a profile that is invalid, or a seller whose company is missing or not theirs, never becomes a session', async () => {
  const { api, auth } = await boot();
  seed(api, 'bad@x.test', { role: 'delivery' as never });
  await assert.rejects(auth.signIn('bad@x.test', 'Passw0rd!'), (e: unknown) => e instanceof AuthFailure && e.code === 'auth/profile-unavailable' && /invalid account record/.test(e.message)); // the API data is rejected at the service layer
  const a = seed(api, 'nocompany@x.test', { id: 'u8', role: 'company', companyId: 'missing' });
  api.data['users']!.find((u) => u.firebaseUid === a.uid).id = 'u8';
  await assert.rejects(auth.signIn('nocompany@x.test', 'Passw0rd!'), failure('auth/company-missing'));
  const b = seed(api, 'thief@x.test', { role: 'company', companyId: 'c9' });
  api.data['companies']!.push(company({ id: 'c9', ownerUserId: 'somebody-else', ownerFirebaseUid: 'x' }));
  await assert.rejects(auth.signIn('thief@x.test', 'Passw0rd!'), failure('auth/company-missing'));
  assert.equal(auth.user(), null);
  assert.ok(b);
});

test('sign out clears the session and signs out of Firebase', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', {});
  await auth.signIn('cara@x.test', 'Passw0rd!');
  await auth.signOut(true);
  assert.equal(auth.user(), null);
  assert.equal(auth.firebaseUser(), null);
  assert.equal(auth.isLoggedIn(), false);
  assert.ok(fb.log.includes('signOut'));
});

// ---------- session restoration ----------
async function restore(setup: (api: FakeApi) => void) {
  fb.reset();
  const api0 = new FakeApi();
  setup(api0);
  // Firebase already holds a session; AuthService must decide whether to accept it
  const injectorApi = api0;
  const injector = Injector.create({
    providers: [
      { provide: NgZone, useValue: { run: (fn: () => unknown) => fn() } },
      { provide: MockApiService, useValue: injectorApi },
      { provide: NotificationService, useValue: { accountDecision: async () => {}, companyDecision: async () => {} } },
      { provide: CategoryService, useValue: { list: async () => CATEGORIES } },
      { provide: UserService, useClass: UserService, deps: [] },
      { provide: CompanyService, useClass: CompanyService, deps: [] },
      { provide: AuthService, useClass: AuthService, deps: [] },
    ],
  });
  const auth = runInInjectionContext(injector, () => injector.get(AuthService));
  await auth.whenReady();
  return { api: injectorApi, auth };
}

test('session restore: a stored Firebase session with a normal profile signs the user back in', async () => {
  const { auth } = await restore((api) => { fb.current = seed(api, 'cara@x.test', { role: 'customer' }).user; });
  assert.equal(auth.user()?.email, 'cara@x.test');
  assert.equal(auth.ready(), true);
});

test('session restore: suspended, unverified-without-profile and passkey-only sessions stay signed out', async () => {
  let r = await restore((api) => { fb.current = seed(api, 's@x.test', { status: 'suspended' }).user; });
  assert.equal(r.auth.user(), null);
  assert.ok(fb.log.includes('signOut'));

  r = await restore((api) => { fb.current = seed(api, 'u@x.test', null, { emailVerified: false }).user; });
  assert.equal(r.auth.user(), null, 'no profile and the email is not verified');
  assert.equal(r.api.data['users']!.length, 0, 'and no profile is created');

  r = await restore((api) => { fb.current = seed(api, 'p@x.test', {}, { providers: ['oidc.passkey'] }).user; });
  assert.equal(r.auth.user(), null, 'a login that was never registered with a password has no profile');
});

test('orphan recovery: a verified login without a profile becomes a plain customer, nothing more', async () => {
  const { api, auth } = await restore((a) => { fb.current = seed(a, 'orphan@x.test', null, { emailVerified: true }).user; });
  const me = auth.user()!;
  assert.equal(me.role, 'customer');
  assert.equal(me.status, 'active');
  assert.equal(me.companyId, null);
  assert.equal(api.data['users']!.length, 1);
  assert.equal(api.data['companies']!.length, 0);
});

test('account linking: the same email on a different login never takes over an existing profile', async () => {
  const { api, auth } = await restore((a) => {
    a.data['users']!.push(user({ id: 'boss', firebaseUid: 'ORIGINAL-UID', email: 'boss@x.test', role: 'admin' }), user({ id: 'own', firebaseUid: 'OWNER-UID', email: 'owner@x.test', role: 'company', companyId: 'c1' }));
    a.data['companies']!.push(company({ ownerUserId: 'own', ownerFirebaseUid: 'OWNER-UID' }));
    fb.current = seed(a, 'boss@x.test', null, { emailVerified: true }).user; // a new, verified login with the admin's email
  });
  assert.equal(auth.user(), null, 'no session');
  assert.equal(api.data['users']!.find((u) => u.id === 'boss').firebaseUid, 'ORIGINAL-UID', 'the admin profile was not reassigned');
  assert.equal(api.data['users']!.length, 2, 'and no duplicate profile was created');
  assert.ok(!api.calls.some((c) => c.resource === 'users' && c.op === 'update'), 'nothing was written');
});

test('account linking: an unverified login with a matching email is refused as well', async () => {
  const { auth, api } = await restore((a) => {
    a.data['users']!.push(user({ id: 'boss', firebaseUid: 'ORIGINAL-UID', email: 'boss@x.test', role: 'admin' }));
    fb.current = seed(a, 'boss@x.test', null, { emailVerified: false }).user;
  });
  assert.equal(auth.user(), null);
  assert.equal(api.data['users']![0].firebaseUid, 'ORIGINAL-UID');
});

test('two profiles for one login is a data fault: refused, not guessed', async () => {
  const { auth } = await restore((a) => {
    const acc = seed(a, 'dup@x.test', { id: 'p1', role: 'customer' });
    a.data['users']!.push(user({ id: 'p2', firebaseUid: acc.uid, email: 'dup2@x.test', role: 'admin' }));
    fb.current = acc.user;
  });
  assert.equal(auth.user(), null);
});

test('failed profile resolution: when the API is down the session is dropped, never guessed', async () => {
  fb.reset();
  const api = new FakeApi();
  fb.current = seed(api, 'cara@x.test', {}).user;
  api.failWith = new ApiError(0, 'offline');
  const injector = Injector.create({
    providers: [
      { provide: NgZone, useValue: { run: (fn: () => unknown) => fn() } },
      { provide: MockApiService, useValue: api },
      { provide: NotificationService, useValue: { accountDecision: async () => {}, companyDecision: async () => {} } },
      { provide: CategoryService, useValue: { list: async () => CATEGORIES } },
      { provide: UserService, useClass: UserService, deps: [] },
      { provide: CompanyService, useClass: CompanyService, deps: [] },
      { provide: AuthService, useClass: AuthService, deps: [] },
    ],
  });
  const auth = runInInjectionContext(injector, () => injector.get(AuthService));
  await auth.whenReady();
  assert.equal(auth.user(), null);
  assert.ok(fb.log.includes('signOut'));
});

// ---------- email verification, recovery, re-authentication ----------
test('email verification: the Firebase flag is copied into the profile; resend goes through Firebase', async () => {
  const { api, auth } = await boot();
  const acc = seed(api, 'cara@x.test', { emailVerified: false }, { emailVerified: false });
  await auth.signIn('cara@x.test', 'Passw0rd!');
  assert.equal(await auth.refreshEmailVerification(), false);
  acc.emailVerified = true; // the user clicked the link
  assert.equal(await auth.refreshEmailVerification(), true);
  assert.equal(auth.user()?.emailVerified, true);
  assert.equal(api.data['users']![0].emailVerified, true);
  await auth.resendVerificationEmail();
  assert.ok(fb.log.includes('sendVerification:cara@x.test'));
});

test('password reset: sent for a known email, silent for an unknown one, real failures still surface', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', {});
  await auth.sendPasswordReset(' cara@x.test ');
  assert.ok(fb.log.includes('sendReset:cara@x.test'));
  await auth.sendPasswordReset('ghost@x.test'); // must not reveal that the email is unknown
  assert.ok(!fb.log.includes('sendReset:ghost@x.test'));
  fb.fail['sendReset'] = 'auth/network-request-failed';
  await assert.rejects(auth.sendPasswordReset('cara@x.test'), failure('auth/network-request-failed'));
});

test('re-authentication: a sensitive change needs the current password', async () => {
  const { api, auth } = await boot();
  seed(api, 'cara@x.test', {});
  seed(api, 'taken@x.test', {});
  await auth.signIn('cara@x.test', 'Passw0rd!');
  await assert.rejects(auth.changePassword('wrong', 'NewPassw0rd!'), failure('auth/invalid-credential'));
  assert.ok(!fb.log.includes('updatePassword'), 'the password was not changed');
  await assert.rejects(auth.changePassword('Passw0rd!', 'Passw0rd!'), failure('auth/same-password'));
  await auth.changePassword('Passw0rd!', 'NewPassw0rd!');
  assert.ok(fb.log.includes('updatePassword'));
  await assert.rejects(auth.requestEmailChange('wrong', 'new@x.test'), failure('auth/invalid-credential'));
  await assert.rejects(auth.requestEmailChange('NewPassw0rd!', 'taken@x.test'), failure('auth/email-already-in-use'));
  await assert.rejects(auth.requestEmailChange('NewPassw0rd!', 'not-an-email'), failure('auth/invalid-email'));
  await assert.rejects(auth.requestEmailChange('NewPassw0rd!', ' CARA@x.test '), failure('auth/same-email'));
  assert.ok(!fb.log.some((l) => l.startsWith('verifyBeforeUpdateEmail:not') || l.startsWith('verifyBeforeUpdateEmail:cara')), 'nothing was sent for a bad or unchanged address');
  await auth.requestEmailChange('NewPassw0rd!', 'New@x.test');
  assert.ok(fb.log.includes('verifyBeforeUpdateEmail:new@x.test'));
  await assert.rejects(auth.confirmPassword('wrong'), failure('auth/invalid-credential'));
  await auth.confirmPassword('NewPassw0rd!');
});

test('a changed Firebase email follows into the profile only when verified and not already used', async () => {
  const { api, auth } = await restore((a) => {
    const acc = seed(a, 'old@x.test', { email: 'old@x.test' });
    acc.user.email = 'new@x.test'; // changed in Firebase (verified)
    fb.current = acc.user;
  });
  assert.equal(api.data['users']![0].email, 'new@x.test');
  assert.equal(auth.user()?.email, 'new@x.test');

  const taken = await restore((a) => {
    a.data['users']!.push(user({ id: 'other', firebaseUid: 'OTHER', email: 'new@x.test' }));
    const acc = seed(a, 'old@x.test', { email: 'old@x.test' });
    acc.user.email = 'new@x.test';
    fb.current = acc.user;
  });
  assert.equal(taken.auth.user(), null, 'an email another profile uses is never copied across');
});

// ---------- Phase 03: open sessions follow account changes ----------
/** Makes the last check look old, so revalidate() asks the API again. */
const expire = (auth: AuthService) => void ((auth as unknown as { lastChecked: number }).lastChecked = 0);

test('revalidate: asks the API at most once a minute, not on every navigation', async () => {
  const { api, auth } = await restore((a) => { fb.current = seed(a, 'cara@x.test', { role: 'customer' }).user; });
  const before = api.calls.length;
  await auth.revalidate();
  await auth.revalidate();
  assert.equal(api.calls.length, before, 'checked a moment ago: nothing is asked');
  expire(auth);
  await Promise.all([auth.revalidate(), auth.revalidate()]);
  assert.equal(api.calls.filter((c) => c.op === 'get' && c.resource === 'users').length, 1, 'two calls at once share one check');
});

test('revalidate: an administrator suspending the account ends the open session with a clear notice', async () => {
  const { api, auth } = await restore((a) => { fb.current = seed(a, 'cara@x.test', { role: 'customer' }).user; });
  assert.ok(auth.user());
  api.data['users']![0].status = 'suspended';
  expire(auth);
  await auth.revalidate();
  assert.equal(auth.user(), null);
  assert.equal(auth.isLoggedIn(), false);
  assert.match(auth.sessionNotice(), /suspended/);
  assert.ok(fb.log.includes('signOut'), 'the Firebase session is closed too');
});

test('revalidate: an approval or role change reaches the open session', async () => {
  const { api, auth } = await restore((a) => {
    const acc = seed(a, 'biz@x.test', { role: 'company', status: 'pending', companyId: 'co1' });
    a.data['companies']!.push(company({ id: 'co1', ownerUserId: `p-${acc.uid}` }));
    fb.current = acc.user;
  });
  assert.equal(auth.isAwaitingApproval(), true);
  api.data['users']![0].status = 'active';
  expire(auth);
  await auth.revalidate();
  assert.equal(auth.user()?.status, 'active');
  assert.equal(auth.hasRole(['company']), true);
  assert.equal(auth.isAwaitingApproval(), false);
});

test('revalidate: a rejected customer is signed out, a rejected business stays to read the decision', async () => {
  const customerSession = await restore((a) => { fb.current = seed(a, 'c@x.test', { role: 'customer' }).user; });
  customerSession.api.data['users']![0].status = 'rejected';
  expire(customerSession.auth);
  await customerSession.auth.revalidate();
  assert.equal(customerSession.auth.user(), null);
  assert.match(customerSession.auth.sessionNotice(), /not approved/);

  const business = await restore((a) => {
    const acc = seed(a, 'b@x.test', { role: 'company', status: 'pending', companyId: 'co1' });
    a.data['companies']!.push(company({ id: 'co1', ownerUserId: `p-${acc.uid}` }));
    fb.current = acc.user;
  });
  business.api.data['users']![0].status = 'rejected';
  business.api.data['users']![0].statusReason = 'Missing licence';
  expire(business.auth);
  await business.auth.revalidate();
  assert.equal(business.auth.user()?.status, 'rejected');
  assert.equal(business.auth.isRejected(), true);
});

test('revalidate: a deleted or reassigned profile ends the session; an API outage does not', async () => {
  const gone = await restore((a) => { fb.current = seed(a, 'a@x.test', { role: 'customer' }).user; });
  gone.api.data['users'] = [];
  expire(gone.auth);
  await gone.auth.revalidate();
  assert.equal(gone.auth.user(), null);
  assert.match(gone.auth.sessionNotice(), /account changed/);

  const moved = await restore((a) => { fb.current = seed(a, 'b@x.test', { role: 'customer' }).user; });
  moved.api.data['users']![0].firebaseUid = 'someone-else';
  expire(moved.auth);
  await moved.auth.revalidate();
  assert.equal(moved.auth.user(), null, 'the profile now belongs to another login');

  const outage = await restore((a) => { fb.current = seed(a, 'c@x.test', { role: 'customer' }).user; });
  outage.api.failWith = new ApiError(0, 'Cannot reach the server.');
  expire(outage.auth);
  await outage.auth.revalidate(); // must not throw
  assert.equal(outage.auth.user()?.email, 'c@x.test', 'a network problem keeps the session');
  const asked = outage.api.calls.length;
  await outage.auth.revalidate();
  assert.equal(outage.api.calls.length, asked, 'and the failing API is not asked again at once');
});

test('session notice: a restore that was refused explains why; signing in again clears it', async () => {
  const r = await restore((a) => { fb.current = seed(a, 's@x.test', { status: 'suspended', statusReason: 'Abuse' }).user; });
  await new Promise((resolve) => setTimeout(resolve, 0)); // the sign-out event settles a tick after the session check
  assert.equal(r.auth.user(), null);
  assert.match(r.auth.sessionNotice(), /suspended/);
  assert.match(r.auth.sessionNotice(), /Abuse/);
  seed(r.api, 'ok@x.test', { role: 'customer' });
  await r.auth.signIn('ok@x.test', 'Passw0rd!');
  assert.equal(r.auth.sessionNotice(), '');
});

test('sign out clears the account: nothing of the old session is left in the signals', async () => {
  const { auth } = await restore((a) => { fb.current = seed(a, 'cara@x.test', { role: 'customer' }).user; });
  assert.ok(auth.user() && auth.firebaseUser());
  await auth.signOut(true);
  assert.equal(auth.user(), null);
  assert.equal(auth.firebaseUser(), null);
  assert.equal(auth.hasRole(['customer']), false);
  assert.equal(auth.needsEmailVerification(), false);
  await auth.revalidate(); // signed out: nothing to check, nothing thrown
});

// ---------- Phase 04: the person AND the business decide ----------
/** A signed-in seller whose owner account is active; the company has the given status. */
function sellerSession(companyStatus: 'pending' | 'approved' | 'rejected' | 'suspended', role: 'company' | 'service_provider' = 'company') {
  return restore((a) => {
    const provider = role === 'service_provider';
    const acc = seed(a, 'biz@x.test', { role, status: 'active', companyId: 'co1', serviceCategoryId: provider ? '1' : null });
    a.data['companies']!.push(company({ id: 'co1', ownerUserId: `p-${acc.uid}`, status: companyStatus, ...(provider && { companyType: 'service_provider', serviceCategoryId: '1', equipmentActivity: null }) }));
    fb.current = acc.user;
  });
}

test('a business with a suspended, rejected or pending company has no access even though its owner account is active', async () => {
  for (const [status, awaiting] of [['suspended', 'suspended'], ['rejected', 'rejected'], ['pending', 'pending']] as const) {
    const { auth } = await sellerSession(status);
    assert.equal(auth.user()?.status, 'active', 'the person is active');
    assert.equal(auth.effectiveStatus(), awaiting, status);
    assert.equal(auth.hasRole(['company']), false, `${status}: roleGuard must not let it in`);
    assert.equal(auth.isAwaitingApproval(), true, `${status}: it is sent to the status page`);
  }
  const ok = await sellerSession('approved');
  assert.equal(ok.auth.effectiveStatus(), 'active');
  assert.equal(ok.auth.hasRole(['company']), true);
  assert.equal(ok.auth.isAwaitingApproval(), false);
  assert.equal(ok.auth.isRejected(), false);
  const rejected = await sellerSession('rejected');
  assert.equal(rejected.auth.isRejected(), true);
});

test('customers and administrators are not judged by a company', async () => {
  const c = await restore((a) => { fb.current = seed(a, 'c@x.test', { role: 'customer' }).user; });
  assert.equal(c.auth.effectiveStatus(), 'active');
  assert.equal(c.auth.companyStatus(), null);
  assert.equal(c.auth.hasRole(['customer']), true);
  assert.equal(c.auth.hasRole(['admin', 'company']), false);
  const admin = await restore((a) => { fb.current = seed(a, 'a@x.test', { role: 'admin' }).user; });
  assert.equal(admin.auth.hasRole(['admin']), true);
  assert.equal(admin.auth.hasRole(['company']), false);
});

test('revalidate: suspending the company while the owner is signed in closes the dashboard; reinstating reopens it', async () => {
  const { api, auth } = await sellerSession('approved', 'service_provider');
  assert.equal(auth.hasRole(['service_provider']), true);
  api.data['companies']![0].status = 'suspended';
  expire(auth);
  await auth.revalidate();
  assert.ok(auth.user(), 'the person stays signed in to read the decision');
  assert.equal(auth.hasRole(['service_provider']), false);
  assert.equal(auth.isAwaitingApproval(), true);
  api.data['companies']![0].status = 'approved';
  expire(auth);
  await auth.revalidate();
  assert.equal(auth.hasRole(['service_provider']), true);
});

test('revalidate: a deleted or reassigned company ends the seller session', async () => {
  const gone = await sellerSession('approved');
  gone.api.data['companies'] = [];
  expire(gone.auth);
  await gone.auth.revalidate();
  assert.equal(gone.auth.user(), null);
  assert.match(gone.auth.sessionNotice(), /company/i);

  const stolen = await sellerSession('approved');
  stolen.api.data['companies']![0].ownerUserId = 'someone-else';
  expire(stolen.auth);
  await stolen.auth.revalidate();
  assert.equal(stolen.auth.user(), null, 'a company that belongs to another owner is never trusted');
});

test('stale authorization: when the API cannot confirm the account, administrator and business routes stay closed', async () => {
  const { api, auth } = await sellerSession('approved');
  assert.equal(auth.verifiedRecently(), true, 'confirmed at sign in');
  (auth as unknown as { lastVerified: number }).lastVerified = Date.now() - 10 * 60_000;
  api.failWith = new ApiError(0, 'offline');
  expire(auth);
  await auth.revalidate();
  assert.ok(auth.user(), 'the session itself is kept');
  assert.equal(auth.verifiedRecently(), false, 'but it is not confirmed any more');
  api.failWith = null;
  expire(auth);
  await auth.revalidate();
  assert.equal(auth.verifiedRecently(), true, 'confirmed again once the API answers');
});

test('sign out forgets the company status as well', async () => {
  const { auth } = await sellerSession('approved');
  await auth.signOut(true);
  assert.equal(auth.companyStatus(), null);
  assert.equal(auth.effectiveStatus(), null);
});
