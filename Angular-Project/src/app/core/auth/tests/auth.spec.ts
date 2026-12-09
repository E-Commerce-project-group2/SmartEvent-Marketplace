// FRONTEND tests only: pure rules and the services with an in-memory stand-in for MockAPI. They prove what the app
// does and refuses. They do NOT prove server-side authorization: MockAPI has none (see docs/AUTHORIZATION.md).
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../data/mock-api.service';
import { ANONYMOUS_CONTEXT, SERVICE_CATEGORY_SLUGS, buildAiPermissionContext, effectivePermissions, hasCategory, hasPermission, hasRole, isServiceCategorySlug, ownsCompany } from '../authorization.models';
import type { AuthorizationContext } from '../authorization.models';
import { isValidCompanyRecord, isValidUserRecord } from '../../data/user-company.models';
import { CATEGORIES, build, company, sessionOf, user } from './support';

// ---------- roles, categories, permissions ----------
test('exactly eight service categories, and only they are accepted', () => {
  assert.equal(SERVICE_CATEGORY_SLUGS.length, 8);
  assert.ok(isServiceCategorySlug('delivery'));
  assert.ok(!isServiceCategorySlug('made-up'));
  assert.ok(!isServiceCategorySlug(7));
});

test('four roles only: a manager or delivery role is not a valid record', () => {
  assert.ok(isValidUserRecord(user()));
  for (const role of ['delivery', 'company_manager', 'department_manager', '', undefined]) assert.ok(!isValidUserRecord(user({ role: role as never })), String(role));
});

test('invalid API rows are rejected: missing id, bad status, non-object', () => {
  assert.ok(!isValidUserRecord(user({ status: 'needs_correction' as never }))); // prepared, not approved
  assert.ok(isValidUserRecord(user({ status: 'rejected' })));
  assert.ok(!isValidUserRecord(user({ id: '' })));
  assert.ok(!isValidUserRecord(null));
  assert.ok(!isValidCompanyRecord(company({ status: 'weird' as never })));
  assert.ok(!isValidCompanyRecord({ id: '1' }));
});

test('pending, suspended and unapproved sellers get no seller permissions', () => {
  assert.deepEqual(effectivePermissions('customer', 'suspended', false, null), []);
  assert.deepEqual(effectivePermissions('admin', 'pending', false, null), []);
  const unapproved = effectivePermissions('company', 'active', false, null);
  assert.ok(!unapproved.includes('company:manage-own') && unapproved.includes('catalog:browse'));
  assert.ok(effectivePermissions('company', 'active', true, null).includes('product:manage-own'));
});

test('delivery permission belongs to the Delivery category of a service provider only', () => {
  assert.ok(effectivePermissions('service_provider', 'active', true, 'delivery').includes('delivery:manage-own'));
  assert.ok(!effectivePermissions('service_provider', 'active', true, 'food-catering').includes('delivery:manage-own'));
  assert.ok(!effectivePermissions('company', 'active', true, 'delivery').includes('delivery:manage-own'));
});

const ctx = (o: Partial<AuthorizationContext>): AuthorizationContext => ({ ...ANONYMOUS_CONTEXT, authenticated: true, status: 'active', ...o });

test('role, category and ownership checks', () => {
  const sp = ctx({ role: 'service_provider', serviceCategorySlug: 'food-catering', companyId: 'c1', companyApproved: true, userId: 'u1' });
  assert.ok(hasRole(sp, ['service_provider']) && !hasRole(sp, ['admin']));
  assert.ok(hasCategory(sp, ['food-catering']) && !hasCategory(sp, ['delivery']));
  assert.ok(!hasCategory(ctx({ role: 'company', serviceCategorySlug: 'delivery' }), ['delivery']));
  assert.ok(ownsCompany(sp, 'c1') && !ownsCompany(sp, 'c2') && !ownsCompany(ANONYMOUS_CONTEXT, 'c1'));
  assert.ok(!ownsCompany({ ...sp, companyApproved: false }, 'c1'));
  assert.ok(!hasPermission(ANONYMOUS_CONTEXT, 'catalog:browse'));
});

test('AI context: none when signed out or not active; never carries admin powers, tokens or account mutation', () => {
  assert.equal(buildAiPermissionContext(ANONYMOUS_CONTEXT), null);
  assert.equal(buildAiPermissionContext(ctx({ userId: 'u', role: 'customer', status: 'suspended', permissions: ['ai:use'] })), null);
  assert.equal(buildAiPermissionContext(ctx({ userId: 'u', role: 'customer', permissions: ['catalog:browse'] })), null);
  const admin = buildAiPermissionContext(ctx({ userId: 'a', role: 'admin', permissions: effectivePermissions('admin', 'active', false, null) }))!;
  assert.equal(admin.canMutateAccounts, false);
  assert.ok(!admin.capabilities.some((p) => p.startsWith('admin:')));
  const text = JSON.stringify(buildAiPermissionContext(ctx({ userId: 'u', role: 'customer', firebaseUid: 'SECRET-UID', permissions: ['ai:use'] })));
  assert.ok(!text.includes('SECRET-UID') && !/token|password/i.test(text));
  const unapproved = buildAiPermissionContext(ctx({ userId: 'u', role: 'company', companyId: 'c1', companyApproved: false, permissions: ['ai:use'] }))!;
  assert.equal(unapproved.companyId, null);
});

// ---------- UserService ----------
test('profile update refuses role escalation and every privileged field', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user());
  for (const patch of [{ role: 'admin' }, { status: 'active' }, { companyId: 'c9' }, { serviceCategoryId: '8' }, { email: 'x@x.test' }, { firebaseUid: 'z' }]) {
    await assert.rejects(users.updateProfile('u1', patch as never), (e: ApiError) => e.status === 403, JSON.stringify(patch));
  }
  assert.equal(api.data['users']![0].role, 'customer');
  const ok = await users.updateProfile('u1', { name: 'New name' });
  assert.equal(ok.name, 'New name');
});

test('addresses need exactly one default', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user());
  const a = (id: string, isDefault: boolean) =>
    ({ id, isDefault, label: 'Home', recipientName: 'Sam Lee', phone: '+962791234567', line1: 'Main street 1', line2: '', city: 'Amman', governorate: 'Amman', postalCode: '', country: 'Jordan', notes: '' }) as never;
  await assert.rejects(users.setAddresses('u1', [a('1', false), a('2', false)]), (e: ApiError) => e.status === 400);
  await assert.rejects(users.setAddresses('u1', [a('1', true), a('2', true)]), (e: ApiError) => e.status === 400);
  await users.setAddresses('u1', [a('1', true), a('2', false)]);
});

test('an administrator account cannot be created through the app', async () => {
  const { users } = build();
  await assert.rejects(users.create({ firebaseUid: 'f', email: 'n@x.test', name: 'N', role: 'admin', status: 'active' }), (e: ApiError) => e.status === 403);
});

test('only a service provider has a category, and it has exactly one', async () => {
  const { users } = build();
  const base = { firebaseUid: 'f', email: 'n@x.test', name: 'N', status: 'pending' as const };
  await assert.rejects(users.create({ ...base, role: 'service_provider' }), (e: ApiError) => e.status === 400);
  await assert.rejects(users.create({ ...base, role: 'customer', serviceCategoryId: '1' }), (e: ApiError) => e.status === 400);
  assert.equal((await users.create({ ...base, role: 'service_provider', serviceCategoryId: '1' })).serviceCategoryId, '1');
});

test('invalid or missing profile responses are failures, not users', async () => {
  const { api, users } = build();
  api.data['users']!.push({ id: '5', firebaseUid: 'fb5', email: 'a@x.test', role: 'delivery', status: 'active' });
  await assert.rejects(users.findByFirebaseUid('fb5'), (e: ApiError) => e.status === 502);
  assert.equal(await users.findByFirebaseUid('nobody'), null);
  assert.equal(await users.getById('nope'), null);
});

test('external API failure is passed on, never turned into a fake success', async () => {
  const { api, users, companies } = build();
  api.failWith = new ApiError(0, 'offline');
  await assert.rejects(users.findByFirebaseUid('x'), (e: ApiError) => e.status === 0);
  await assert.rejects(companies.listPublic(), (e: ApiError) => e.status === 0);
});

test('invitation lookup returns only id, name and avatar for another active user', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user({ id: 'u2', email: 'b@x.test', name: 'B', phone: '+962700000000', role: 'customer' }), user({ id: 'u3', email: 'c@x.test', status: 'suspended' }), user());
  const hit = await users.lookupForInvitation('B@x.test', 'u1');
  assert.deepEqual(Object.keys(hit!).sort(), ['avatar', 'id', 'name']);
  assert.equal(await users.lookupForInvitation('c@x.test', 'u1'), null); // not active
  assert.equal(await users.lookupForInvitation('a@x.test', 'u1'), null); // yourself
  await assert.rejects(users.lookupForInvitation('not-an-email', 'u1'), (e: ApiError) => e.status === 400);
  await assert.rejects(users.lookupForInvitation('b@x.test', 'u3'), (e: ApiError) => e.status === 403); // a requester id that is not the session
});

// ---------- CompanyService ----------
const ownerRecord = (o: Parameters<typeof user>[0] = {}) => user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'company', companyId: 'c1', ...o });

test('company profile edit: owner only, allowed fields only, not when suspended or rejected', async () => {
  const t = build(sessionOf(ownerRecord()));
  const { api, companies } = t;
  api.data['users']!.push(ownerRecord(), user({ id: 'u3', firebaseUid: 'fb3', email: 'o3@x.test', role: 'company', companyId: 'c3' }));
  api.data['companies']!.push(company(), company({ id: 'c2', ownerUserId: 'u9', slug: 'other' }), company({ id: 'c3', ownerUserId: 'u3', status: 'suspended', slug: 'sus' }));
  assert.equal((await companies.updateOwnProfile('c1', { tagline: 'Hi' })).tagline, 'Hi');
  await assert.rejects(companies.updateOwnProfile('c2', { tagline: 'x' }), (e: ApiError) => e.status === 403); // cross-company
  await assert.rejects(companies.updateOwnProfile('c1', { status: 'approved', rating: 5 } as never), (e: ApiError) => e.status === 403);
  await assert.rejects(companies.updateOwnProfile('c1', { serviceCategoryId: '8' } as never), (e: ApiError) => e.status === 403);
  await assert.rejects(companies.updateOwnProfile('c1', { tagline: 'x' }, { id: 'someone-else' }), (e: ApiError) => e.status === 403); // actor that is not the session
  t.signInAs(sessionOf(user({ id: 'u3', firebaseUid: 'fb3', role: 'company', companyId: 'c3' })));
  await assert.rejects(companies.updateOwnProfile('c3', { tagline: 'x' }), (e: ApiError) => e.status === 403); // suspended company
  api.data['companies']![2].status = 'rejected';
  await assert.rejects(companies.updateOwnProfile('c3', { tagline: 'x' }), (e: ApiError) => e.status === 403); // rejected company
});

test('company profile edit: the account is judged by the API record, not by what the session claims', async () => {
  const t = build(sessionOf(ownerRecord()));
  t.api.data['users']!.push(ownerRecord({ status: 'suspended' })); // suspended after sign in; the cached session still says active
  t.api.data['companies']!.push(company());
  await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }), (e: ApiError) => e.status === 403);
  t.signInAs(sessionOf(ownerRecord({ role: 'customer' })));
  t.api.data['users']![0].status = 'active';
  t.api.data['users']![0].role = 'customer'; // role changed to customer in the API
  await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }), (e: ApiError) => e.status === 403);
  t.signInAs(null);
  await assert.rejects(t.companies.updateOwnProfile('c1', { tagline: 'x' }), (e: ApiError) => e.status === 401);
});

test('company needs a valid type relationship: provider with category, equipment with activity', async () => {
  const { companies } = build();
  const base = { ownerUserId: 'u2', ownerFirebaseUid: 'fb2', name: 'Acme', businessTypes: ['equipment' as const], governorate: 'Amman' as const };
  await assert.rejects(companies.create({ ...base, companyType: 'service_provider' }), (e: ApiError) => e.status === 400);
  await assert.rejects(companies.create({ ...base, companyType: 'equipment_company', serviceCategoryId: '1', equipmentActivity: 'both' }), (e: ApiError) => e.status === 400);
  await assert.rejects(companies.create({ ...base, companyType: 'equipment_company' }), (e: ApiError) => e.status === 400);
  const eq = await companies.create({ ...base, companyType: 'equipment_company', equipmentActivity: 'both' });
  assert.equal(eq.status, 'pending');
  assert.equal(eq.serviceCategoryId, null);
  const sp = await companies.create({ ...base, name: 'Prov', companyType: 'service_provider', serviceCategoryId: '8' });
  assert.equal(sp.equipmentActivity, null);
});

test('missing company relationship: user with no company gets none', async () => {
  const { api, companies } = build();
  api.data['companies']!.push(company({ ownerUserId: 'someone-else' }));
  assert.equal(await companies.getForUser({ id: 'u2', role: 'company', companyId: 'c1' }), null); // owner mismatch
  assert.equal(await companies.getForUser({ id: 'u2', role: 'company', companyId: null }), null);
  assert.equal(await companies.getForUser({ id: 'u2', role: 'customer', companyId: 'c1' }), null);
});

test('public lists show approved companies only and filter by category', async () => {
  const { api, companies } = build();
  api.data['companies']!.push(company({ id: 'a', slug: 'a', serviceCategoryId: '8', companyType: 'service_provider' }), company({ id: 'b', slug: 'b', status: 'pending', serviceCategoryId: '8' }), company({ id: 'c', slug: 'c', serviceCategoryId: '1' }));
  assert.deepEqual((await companies.searchPublic({ categoryId: '8' })).map((c) => c.id), ['a']);
  assert.deepEqual((await companies.listDeliveryProviders()).map((c) => c.id), ['a']);
});

test('Delivery directory is empty (not faked) while the Delivery category does not exist', async () => {
  const { api, companies, setCategories } = build();
  api.data['companies']!.push(company({ serviceCategoryId: '8' }));
  setCategories(CATEGORIES.filter((c) => c.slug !== 'delivery'));
  assert.equal(await companies.deliveryCategoryId(), null);
  assert.deepEqual(await companies.listDeliveryProviders(), []);
});

test('admin decisions need an active admin; correction is refused; reinstate only from suspended', async () => {
  const t = build(sessionOf(user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' })));
  const { api, companies } = t;
  api.data['users']!.push(user({ id: 'adm', firebaseUid: 'fba', email: 'adm@x.test', role: 'admin' }), user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' }), user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'company', status: 'pending', companyId: 'c1' }));
  api.data['companies']!.push(company({ status: 'pending' }));
  await assert.rejects(companies.approve('c1'), (e: ApiError) => e.status === 403); // a customer session cannot decide
  await assert.rejects(companies.approve('c1', 'adm'), (e: ApiError) => e.status === 403); // naming an admin id does not make you one
  t.signInAs(null);
  await assert.rejects(companies.approve('c1', 'adm'), (e: ApiError) => e.status === 401);
  t.signInAs(sessionOf(user({ id: 'adm', firebaseUid: 'fba', email: 'adm@x.test', role: 'admin' })));
  await assert.rejects(companies.requestCorrection('c1', 'why', 'adm'), (e: ApiError) => e.status === 501);
  await assert.rejects(companies.reject('c1', ' ', 'adm'), (e: ApiError) => e.status === 400);
  await assert.rejects(companies.reinstate('c1', 'adm'), (e: ApiError) => e.status === 400);
  assert.equal((await companies.approve('c1', 'adm')).status, 'approved');
  assert.equal(api.data['users']!.find((u) => u.id === 'u2').status, 'active');
  await companies.suspend('c1', 'policy', 'adm');
  assert.equal((await companies.reinstate('c1', 'adm')).status, 'approved');
});

// ---------- AuthorizationService (account state comes from the API, not from the caller) ----------
test('authorization context: signed out has nothing; unapproved seller is limited; cross-company is denied', async () => {
  assert.deepEqual((await build(null).authz.context()).permissions, []);

  const seller = { id: 'u2', firebaseUid: 'fb2', role: 'service_provider', status: 'active', companyId: 'c1', serviceCategoryId: '8', emailVerified: true };
  const t = build(seller);
  t.api.data['companies']!.push(company({ status: 'pending', companyType: 'service_provider', serviceCategoryId: '8' }));
  let c = await t.authz.context();
  assert.equal(c.companyApproved, false);
  assert.ok(!c.permissions.includes('service:manage-own'));
  assert.equal(await t.authz.aiContext().then((x) => x?.companyId ?? null), null);

  t.api.data['companies']![0].status = 'approved';
  c = await t.authz.context();
  assert.equal(c.serviceCategorySlug, 'delivery');
  assert.ok(c.permissions.includes('delivery:manage-own'));
  assert.ok(await t.authz.ownsCompany('c1'));
  assert.ok(!(await t.authz.ownsCompany('c2')));
  assert.ok(await t.authz.hasCategory(['delivery']));
  assert.ok(!(await t.authz.hasCategory(['food-catering'])));
});

test('a category id that is not one of the eight gives no category', async () => {
  const t = build({ id: 'u2', firebaseUid: 'f', role: 'service_provider', status: 'active', companyId: 'c1', serviceCategoryId: '9', emailVerified: true });
  t.api.data['companies']!.push(company({ serviceCategoryId: '9', companyType: 'service_provider' }));
  assert.equal((await t.authz.context()).serviceCategorySlug, null);
});

test('a company owner cannot claim another company by changing the id in their own profile', async () => {
  const t = build({ id: 'u2', firebaseUid: 'f', role: 'company', status: 'active', companyId: 'c2', emailVerified: true });
  t.api.data['companies']!.push(company({ id: 'c1', ownerUserId: 'u9', slug: 'x' }), company({ id: 'c2', ownerUserId: 'u2', slug: 'y' }));
  assert.equal((await t.authz.context()).companyId, 'c2');
  t.api.data['companies']![1].ownerUserId = 'someone-else'; // profile points at c2 but c2 is not theirs
  assert.equal((await t.authz.context()).companyId, null);
});
