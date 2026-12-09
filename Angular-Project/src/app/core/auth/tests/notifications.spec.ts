// Phase 09: ACC-06 (account and company decision notifications) and SEC-02 (AI permission context).
// FRONTEND tests with in-memory fakes. A notification is a record in MockAPI: nothing here proves delivery to a real person
// or any server-side authorization.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../data/mock-api.service';
import { build, company, sessionOf, user } from './support';

const admin = () => user({ id: 'adm', firebaseUid: 'fba', email: 'adm@x.test', role: 'admin' });
const customer = () => user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' });
const owner = (o: Parameters<typeof user>[0] = {}) => user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'company', status: 'pending', companyId: 'c1', ...o });
function world(companyStatus: 'pending' | 'approved' | 'suspended' | 'rejected' = 'pending', ownerStatus: 'pending' | 'active' | 'suspended' = 'pending') {
  const t = build(sessionOf(admin()));
  t.api.data['users']!.push(admin(), customer(), owner({ status: ownerStatus }));
  t.api.data['companies']!.push(company({ status: companyStatus, name: 'Acme Events' }));
  return t;
}

test('ACC-06 company approval: the owner (and only the owner) is told, once, with the company name', async () => {
  const t = world();
  const r = await t.companies.decide('c1', 'approved', '', 'adm');
  assert.equal(r.notified, true);
  assert.equal(t.notices.length, 1);
  const [userId, status, name] = t.notices[0]!.args;
  assert.deepEqual([t.notices[0]!.kind, userId, status, name], ['company', 'u2', 'approved', 'Acme Events']);
});

test('ACC-06 company rejection and suspension carry the reason; reinstatement has its own message', async () => {
  const t = world();
  await t.companies.decide('c1', 'rejected', 'Missing documents', 'adm');
  assert.deepEqual(t.notices[0]!.args.slice(1, 4), ['rejected', 'Acme Events', 'Missing documents']);
  const s = world('approved', 'active');
  await s.companies.decide('c1', 'suspended', 'Complaints', 'adm');
  assert.deepEqual(s.notices[0]!.args.slice(1, 4), ['suspended', 'Acme Events', 'Complaints']);
  await s.companies.reinstate('c1', 'adm');
  const last = s.notices[s.notices.length - 1]!;
  assert.equal(last.kind, 'user');
  assert.deepEqual(last.args.slice(0, 3), ['u2', 'company_reactivated', 'Company reinstated']); // not "approved"
  assert.match(String(last.args[3]), /reinstated/);
});

test('ACC-06 account suspension and reinstatement tell the account itself', async () => {
  const t = world();
  const a = await t.users.decide('cust', 'suspended', 'Abuse', 'adm');
  assert.equal(a.notified, true);
  assert.deepEqual([t.notices[0]!.kind, ...t.notices[0]!.args.slice(0, 3)], ['account', 'cust', 'suspended', 'Abuse']);
  const b = await t.users.decide('cust', 'active', '', 'adm');
  assert.equal(b.notified, true);
  const last = t.notices[1]!;
  assert.deepEqual([last.kind, ...last.args.slice(0, 3)], ['user', 'cust', 'account_reactivated', 'Account reinstated']);
});

test('ACC-06 account rejection has no notification type: nothing is sent and nothing is claimed', async () => {
  const t = world();
  const r = await t.users.decide('u2', 'rejected', 'Not eligible', 'adm');
  assert.equal(r.record.status, 'rejected');
  assert.equal(r.notified, false);
  assert.equal(t.notices.length, 0);
});

test('ACC-06 a failing notification service never undoes the decision and is reported as not delivered', async () => {
  const t = world();
  t.failNotices();
  const c = await t.companies.decide('c1', 'approved', '', 'adm');
  assert.equal(c.record.status, 'approved');
  assert.equal(c.notified, false);
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u2').status, 'active'); // the owner account still followed
  const u = await t.users.decide('cust', 'suspended', 'Abuse', 'adm');
  assert.equal(u.record.status, 'suspended');
  assert.equal(u.notified, false);
  assert.equal(t.notices.length, 0);
});

test('ACC-06 no notification without an authorized decision, and none for a refused or repeated one', async () => {
  const t = world();
  t.signInAs(sessionOf(customer()));
  await assert.rejects(t.companies.decide('c1', 'approved', '', 'cust'), (e: ApiError) => e.status === 403);
  await assert.rejects(t.users.decide('cust', 'suspended', 'x', 'cust'), (e: ApiError) => e.status === 403);
  t.signInAs(sessionOf(admin()));
  await assert.rejects(t.users.decide('adm', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 403); // not yourself
  await assert.rejects(t.companies.decide('c1', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 409); // pending cannot be suspended
  assert.equal(t.notices.length, 0);
  await t.companies.decide('c1', 'approved', '', 'adm');
  await assert.rejects(t.companies.decide('c1', 'approved', '', 'adm'), (e: ApiError) => e.status === 409); // a double click cannot notify twice
  assert.equal(t.notices.length, 1);
});

// ---------- SEC-02 ----------
test('SEC-02 AI context follows fresh API state: role change, account suspension and company suspension invalidate it', async () => {
  const rec = owner({ status: 'active', role: 'company' });
  const t = build(sessionOf(rec));
  t.api.data['users']!.push(rec);
  t.api.data['companies']!.push(company({ status: 'approved' }));
  const first = (await t.authz.aiContext())!;
  assert.equal(first.companyId, 'c1');
  assert.equal(first.accountStatus, 'active');
  assert.ok(first.capabilities.includes('ai:use'));

  t.api.data['users']![0].role = 'customer'; // role changed in the API after sign-in; the session still says company
  const asCustomer = await t.authz.aiContext();
  assert.equal(asCustomer?.role, 'customer');
  assert.equal(asCustomer?.companyId, null);
  t.api.data['users']![0].role = 'company';

  t.api.data['companies']![0].status = 'suspended';
  assert.equal(await t.authz.aiContext(), null, 'a suspended company has no assistant');
  t.api.data['companies']![0].status = 'approved';
  assert.ok(await t.authz.aiContext());

  t.api.data['users']![0].status = 'suspended';
  assert.equal(await t.authz.aiContext(), null, 'a suspended account has no assistant');
  t.api.data['users']![0].status = 'active';

  t.api.failWith = new ApiError(500, 'down'); // cannot be confirmed: fail closed
  assert.equal(await t.authz.aiContext(), null);
});

test('SEC-02 sensitive actions need a fresh check, and the provider category comes from the company, not the prompt', async () => {
  const rec = owner({ status: 'active', role: 'service_provider', serviceCategoryId: '1' });
  const t = build(sessionOf(rec));
  t.setCategories([{ id: '1', kind: 'service', slug: 'venue-space-booking', isActive: true }] as never);
  t.api.data['users']!.push(rec);
  t.api.data['companies']!.push(company({ status: 'approved', companyType: 'service_provider', serviceCategoryId: '1' }));
  assert.equal((await t.authz.aiContext())!.serviceCategorySlug, 'venue-space-booking');
  await t.authz.requireFresh('ai:use');
  t.api.data['users']![0].status = 'suspended'; // cached session is stale; the fresh check must refuse
  await assert.rejects(t.authz.requireFresh('ai:use'), (e: ApiError) => e.status === 403);
});
