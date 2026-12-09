// FRONTEND tests: the account lifecycle, admin decisions, requester identity, stale context and the AI context.
// They prove what the app allows and refuses. They do NOT prove server-side authorization: MockAPI has none.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../data/mock-api.service';
import { ACCOUNT_STATUSES, isValidUserRecord } from '../../data/user-company.models';
import {
  ALLOWED_TRANSITIONS, NEEDS_CORRECTION_ENABLED, buildAdminDecision, effectiveAccountStatus, isTransitionAllowed, statusInconsistency,
} from '../account-lifecycle';
import type { LifecycleState } from '../account-lifecycle';
import { build, company, sessionOf, user } from './support';

const STATES: LifecycleState[] = ['pending', 'active', 'rejected', 'suspended'];
const admin = () => user({ id: 'adm', firebaseUid: 'fba', email: 'adm@x.test', role: 'admin' });
const owner = (o: Parameters<typeof user>[0] = {}) => user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'company', status: 'pending', companyId: 'c1', ...o });

/** An admin session with an owner (pending) and a company (pending) in the fake API. */
function world(companyStatus: 'pending' | 'approved' | 'rejected' | 'suspended' = 'pending', ownerStatus: 'pending' | 'active' | 'rejected' | 'suspended' = 'pending') {
  const t = build(sessionOf(admin()));
  t.api.data['users']!.push(admin(), owner({ status: ownerStatus }), user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' }));
  t.api.data['companies']!.push(company({ status: companyStatus }));
  return t;
}

// ---------- the pure lifecycle ----------
test('the lifecycle has exactly four states and rejected is its own state', () => {
  assert.deepEqual([...ACCOUNT_STATUSES].sort(), [...STATES].sort());
  assert.ok(!ACCOUNT_STATUSES.includes('needs_correction' as never));
});

test('only the listed moves are allowed; everything else is refused', () => {
  const allowed = new Set(Object.entries(ALLOWED_TRANSITIONS).flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`)));
  assert.deepEqual([...allowed].sort(), ['active>suspended', 'pending>active', 'pending>rejected', 'rejected>active', 'rejected>pending', 'suspended>active']);
  for (const from of STATES) for (const to of STATES) assert.equal(isTransitionAllowed(from, to), allowed.has(`${from}>${to}`), `${from}>${to}`);
  // the ones that would silently turn a rejection into a suspension, or skip the review
  for (const move of [['pending', 'suspended'], ['active', 'rejected'], ['suspended', 'rejected'], ['rejected', 'suspended'], ['suspended', 'pending'], ['active', 'pending']] as const) {
    assert.ok(!isTransitionAllowed(move[0], move[1]), move.join('>'));
  }
});

test('needs_correction is prepared but switched off: no move reaches or leaves it', () => {
  assert.equal(NEEDS_CORRECTION_ENABLED, false);
  assert.ok(!isTransitionAllowed('pending', 'needs_correction' as never));
  assert.ok(!isTransitionAllowed('needs_correction' as never, 'pending'));
});

test('the decision contract carries actor, reason, time, record version and both statuses', () => {
  const d = buildAdminDecision({ subject: 'company', subjectId: 'c1', actorUserId: 'adm', previousStatus: 'pending', newStatus: 'rejected', reason: '  Missing licence ', recordVersion: 'v1', now: new Date('2027-01-02T03:04:05.000Z') });
  assert.deepEqual(d, { subject: 'company', subjectId: 'c1', actorUserId: 'adm', reason: 'Missing licence', decidedAt: '2027-01-02T03:04:05.000Z', recordVersion: 'v1', previousStatus: 'pending', newStatus: 'rejected' });
});

test('decisions: reason rules, same state, stale version, reason length', () => {
  const base = { subject: 'user' as const, subjectId: 'u', actorUserId: 'adm', recordVersion: 'v1' };
  const fails = (input: Parameters<typeof buildAdminDecision>[0], status: number) => assert.throws(() => buildAdminDecision(input), (e: { status?: number }) => e.status === status);
  fails({ ...base, previousStatus: 'pending', newStatus: 'rejected', reason: ' ' }, 400); // rejection needs a reason
  fails({ ...base, previousStatus: 'active', newStatus: 'suspended', reason: '' }, 400);
  fails({ ...base, previousStatus: 'rejected', newStatus: 'active', reason: '' }, 400); // overturning needs a reason
  fails({ ...base, previousStatus: 'active', newStatus: 'active', reason: 'x' }, 409);
  fails({ ...base, previousStatus: 'pending', newStatus: 'rejected', reason: 'x'.repeat(501) }, 400);
  fails({ ...base, previousStatus: 'pending', newStatus: 'active', reason: '', expectedVersion: 'old' }, 409); // admin looked at an old copy
  buildAdminDecision({ ...base, previousStatus: 'pending', newStatus: 'active', reason: '', expectedVersion: 'v1' }); // no reason needed to approve
  buildAdminDecision({ ...base, previousStatus: 'suspended', newStatus: 'active', reason: '' }); // nor to reinstate
  buildAdminDecision({ ...base, previousStatus: 'rejected', newStatus: 'pending', reason: '' }); // nor to reopen
});

test('effective status is the most restrictive of the person and the company', () => {
  assert.equal(effectiveAccountStatus('company', 'active', 'approved'), 'active');
  assert.equal(effectiveAccountStatus('company', 'active', 'suspended'), 'suspended');
  assert.equal(effectiveAccountStatus('service_provider', 'active', 'rejected'), 'rejected');
  assert.equal(effectiveAccountStatus('company', 'active', 'pending'), 'pending');
  assert.equal(effectiveAccountStatus('company', 'active', null), 'pending'); // seller without a company
  assert.equal(effectiveAccountStatus('company', 'suspended', 'approved'), 'suspended'); // a suspended person stays suspended
  assert.equal(effectiveAccountStatus('customer', 'active', 'suspended'), 'active'); // customers have no company
});

test('status inconsistencies between account and company are reported', () => {
  assert.equal(statusInconsistency('company', 'active', 'approved'), null);
  assert.equal(statusInconsistency('company', 'active', 'suspended'), null); // person active, business suspended: allowed
  assert.ok(statusInconsistency('company', 'active', 'pending'));
  assert.ok(statusInconsistency('company', 'pending', 'approved'));
  assert.ok(statusInconsistency('company', 'rejected', 'approved'));
  assert.ok(statusInconsistency('company', 'pending', 'rejected'));
  assert.ok(statusInconsistency('company', 'active', null));
  assert.equal(statusInconsistency('customer', 'active', null), null);
});

// ---------- company decisions through the service ----------
test('rejecting a company rejects its owner; it is never stored as suspended', async () => {
  const t = world();
  const { record, decision } = await t.companies.decide('c1', 'rejected', 'Missing licence', 'adm');
  assert.equal(record.status, 'rejected');
  assert.equal(record.statusReason, 'Missing licence');
  assert.equal(record.statusHistory.at(-1)?.status, 'rejected');
  const owner = t.api.data['users']!.find((u) => u.id === 'u2');
  assert.equal(owner.status, 'rejected');
  assert.equal(owner.statusReason, 'Missing licence');
  assert.equal(owner.statusChangedBy, 'adm');
  assert.deepEqual([decision.previousStatus, decision.newStatus, decision.actorUserId, decision.reason], ['pending', 'rejected', 'adm', 'Missing licence']);
  assert.equal(decision.recordVersion, 'v1');
});

test('a rejected company can be reopened, or overturned with a reason; the owner follows', async () => {
  const t = world();
  await t.companies.reject('c1', 'No licence', 'adm');
  await assert.rejects(t.companies.suspend('c1', 'x', 'adm'), (e: ApiError) => e.status === 409); // rejection is not turned into suspension
  await assert.rejects(t.companies.approve('c1', 'adm'), (e: ApiError) => e.status === 400); // overturning needs a reason
  assert.equal((await t.companies.reopen('c1', 'adm')).status, 'pending');
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u2').status, 'pending');
  await t.companies.reject('c1', 'Again', 'adm');
  assert.equal((await t.companies.approve('c1', 'adm', 'Licence arrived')).status, 'approved');
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u2').status, 'active');
  assert.equal(t.api.data['companies']![0].statusReason, '', 'the old rejection reason is cleared on approval');
});

test('controlled reinstatement: only suspended -> approved, and reopen only from rejected', async () => {
  const t = world('approved', 'active');
  await assert.rejects(t.companies.reinstate('c1', 'adm'), (e: ApiError) => e.status === 400); // not suspended
  await assert.rejects(t.companies.reopen('c1', 'adm'), (e: ApiError) => e.status === 400); // not rejected
  await assert.rejects(t.companies.reject('c1', 'x', 'adm'), (e: ApiError) => e.status === 409); // approved cannot be rejected
  await t.companies.suspend('c1', 'Complaint', 'adm');
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u2').status, 'active', 'suspending the business does not suspend the person');
  assert.equal((await t.companies.reinstate('c1', 'adm')).status, 'approved');
});

test('a stale admin screen is refused (record version)', async () => {
  const t = world();
  t.api.data['companies']![0].updatedAt = 'v2'; // someone else changed it after the admin loaded it
  await assert.rejects(t.companies.setStatus('c1', 'approved', '', 'adm', 'v1'), (e: ApiError) => e.status === 409);
  assert.equal((await t.companies.setStatus('c1', 'approved', '', 'adm', 'v2')).status, 'approved');
});

test('approving a company does not undo the suspension of the person', async () => {
  const t = world('pending', 'suspended');
  await t.companies.approve('c1', 'adm');
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u2').status, 'suspended');
});

test('correction request stays refused while needs_correction is not approved', async () => {
  const t = world();
  await assert.rejects(t.companies.requestCorrection('c1', 'Please fix', 'adm'), (e: ApiError) => e.status === 501);
  await assert.rejects(t.users.setStatus('u2', 'needs_correction' as never, 'x', 'adm'), (e: ApiError) => e.status === 409);
  assert.ok(!isValidUserRecord(user({ status: 'needs_correction' as never })));
});

// ---------- user decisions through the service ----------
test('user status moves follow the lifecycle and need reasons', async () => {
  const t = world();
  await assert.rejects(t.users.setStatus('cust', 'suspended', ' ', 'adm'), (e: ApiError) => e.status === 400);
  assert.equal((await t.users.setStatus('cust', 'suspended', 'Abuse', 'adm')).status, 'suspended');
  assert.equal((await t.users.setStatus('cust', 'active', '', 'adm')).status, 'active');
  await assert.rejects(t.users.setStatus('cust', 'rejected', 'x', 'adm'), (e: ApiError) => e.status === 409); // active cannot be rejected
  await assert.rejects(t.users.setStatus('u2', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 409); // pending cannot be suspended: reject it instead
  const { record, decision } = await t.users.decide('u2', 'rejected', 'Not eligible', 'adm');
  assert.equal(record.status, 'rejected');
  assert.equal(record.statusReason, 'Not eligible');
  assert.equal(decision.previousStatus, 'pending');
  assert.ok(!t.notices.some((n) => n.kind === 'account' && n.args[1] === 'rejected'), 'no notification type exists for rejection yet');
});

test('admin decisions on users: not yourself, not another admin, not without being an admin', async () => {
  const t = world();
  t.api.data['users']!.push(user({ id: 'adm2', firebaseUid: 'fba2', email: 'adm2@x.test', role: 'admin' }));
  await assert.rejects(t.users.setStatus('adm', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 403);
  await assert.rejects(t.users.setStatus('adm2', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 403);
  await assert.rejects(t.users.setStatus('nobody', 'suspended', 'x', 'adm'), (e: ApiError) => e.status === 404);
  t.signInAs(sessionOf(user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' })));
  await assert.rejects(t.users.setStatus('u2', 'rejected', 'x', 'cust'), (e: ApiError) => e.status === 403);
  t.signInAs(sessionOf(user({ id: 'adm', firebaseUid: 'OTHER-UID', role: 'admin' }))); // session uid does not match the API record
  await assert.rejects(t.users.setStatus('u2', 'rejected', 'x', 'adm'), (e: ApiError) => e.status === 403);
});

test('an administrator who was suspended after signing in can no longer decide', async () => {
  const t = world();
  t.api.data['users']!.find((u) => u.id === 'adm').status = 'suspended'; // cached session still says active
  await assert.rejects(t.companies.approve('c1', 'adm'), (e: ApiError) => e.status === 403);
});

// ---------- requester identity ----------
test('requester identity comes from the session: a caller-supplied id cannot impersonate', async () => {
  const t = build(sessionOf(user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' })));
  t.api.data['users']!.push(user({ id: 'cust', firebaseUid: 'fbc', email: 'c@x.test' }), user({ id: 'u9', firebaseUid: 'fb9', email: 'v@x.test', name: 'Victim' }), admin());
  await assert.rejects(t.users.lookupForInvitation('v@x.test', 'adm'), (e: ApiError) => e.status === 403);
  await assert.rejects(t.users.updateProfile('u9', { name: 'Hacked' }), (e: ApiError) => e.status === 403); // cross-account edit
  await assert.rejects(t.users.setAddresses('u9', []), (e: ApiError) => e.status === 403);
  assert.equal(t.api.data['users']!.find((u) => u.id === 'u9').name, 'Victim');
  assert.equal((await t.users.lookupForInvitation('v@x.test'))?.id, 'u9'); // with no id supplied the session is used
});

// ---------- account state seen by authorization ----------
test('rejected, suspended and pending accounts have no permissions; an approved seller does', async () => {
  const cases: [string, string, string, boolean][] = [
    ['pending', 'pending', 'pending', false], ['rejected', 'rejected', 'rejected', false], ['active', 'suspended', 'suspended', false],
    ['active', 'rejected', 'rejected', false], ['active', 'pending', 'pending', false], ['suspended', 'approved', 'suspended', false], ['active', 'approved', 'active', true],
  ];
  for (const [userStatus, companyStatus, expected, canManage] of cases) {
    const rec = owner({ status: userStatus as never });
    const t = build(sessionOf(rec));
    t.api.data['users']!.push(rec);
    t.api.data['companies']!.push(company({ status: companyStatus as never }));
    const c = await t.authz.context();
    assert.equal(c.status, expected, `${userStatus}/${companyStatus}`);
    assert.equal(c.permissions.includes('company:manage-own'), canManage, `${userStatus}/${companyStatus}`);
  }
});

test('stale context: a cached session still says active, a fresh read applies the change', async () => {
  const rec = owner({ status: 'active' });
  const t = build(sessionOf(rec));
  t.api.data['users']!.push(rec);
  t.api.data['companies']!.push(company());
  assert.ok((await t.authz.context()).permissions.includes('company:manage-own'));
  t.api.data['users']![0].status = 'suspended'; // an admin suspended the account a moment ago
  assert.ok((await t.authz.context()).permissions.includes('company:manage-own'), 'the cached context is stale by design');
  const fresh = await t.authz.context({ fresh: true });
  assert.equal(fresh.status, 'suspended');
  assert.deepEqual(fresh.permissions, []);
});

test('a fresh context fails safe: unreachable API, deleted account or a reassigned uid give nobody', async () => {
  const rec = user({ id: 'u1', firebaseUid: 'fb1' });
  const t = build(sessionOf(rec));
  t.api.data['users']!.push(rec);
  assert.equal((await t.authz.context({ fresh: true })).authenticated, true);
  t.api.data['users']![0].firebaseUid = 'someone-else';
  assert.equal((await t.authz.context({ fresh: true })).authenticated, false);
  t.api.data['users']![0].firebaseUid = 'fb1';
  t.api.failWith = new ApiError(0, 'offline');
  assert.equal((await t.authz.context({ fresh: true })).authenticated, false);
  t.api.failWith = null;
  t.api.data['users']!.length = 0; // deleted
  assert.equal((await t.authz.context({ fresh: true })).authenticated, false);
});

// ---------- the Central AI context ----------
test('AI context: refused for signed out, suspended, rejected, pending and unreachable accounts', async () => {
  const signedOut = build(null);
  assert.equal(await signedOut.authz.aiContext(), null);

  const rec = user();
  const t = build(sessionOf(rec));
  t.api.data['users']!.push(rec);
  assert.equal((await t.authz.aiContext())?.userId, 'u1');
  for (const status of ['suspended', 'rejected', 'pending'] as const) {
    t.api.data['users']![0].status = status; // changed after sign in
    assert.equal(await t.authz.aiContext(), null, status);
  }
  t.api.data['users']![0].status = 'active';
  t.api.failWith = new ApiError(500, 'down');
  assert.equal(await t.authz.aiContext(), null);
});

test('AI context after an account switch belongs to the new account only; admin powers and ids never leak', async () => {
  const a = user({ id: 'u1', firebaseUid: 'fb1' });
  const b = user({ id: 'u5', firebaseUid: 'fb5', email: 'b@x.test', role: 'admin' });
  const t = build(sessionOf(a));
  t.api.data['users']!.push(a, b);
  assert.equal((await t.authz.aiContext())?.userId, 'u1');
  t.signInAs(sessionOf(b));
  const ai = (await t.authz.aiContext())!;
  assert.equal(ai.userId, 'u5');
  assert.ok(!ai.capabilities.some((p) => p.startsWith('admin:')));
  assert.equal(ai.canMutateAccounts, false);
  const text = JSON.stringify(ai);
  assert.ok(!text.includes('fb5') && !/token|password|biometric|credential/i.test(text));
  t.signInAs(null);
  assert.equal(await t.authz.aiContext(), null);
});

test('AI context: an unapproved or wrong-category seller gets no assistant, and an approved one no delivery powers', async () => {
  const rec = user({ id: 'u2', firebaseUid: 'fb2', email: 'p@x.test', role: 'service_provider', companyId: 'c1', serviceCategoryId: '1' });
  const t = build(sessionOf(rec));
  t.api.data['users']!.push(rec);
  t.api.data['companies']!.push(company({ status: 'pending', companyType: 'service_provider', serviceCategoryId: '1' }));
  assert.equal(await t.authz.aiContext(), null); // the business is still pending: no assistant, no company access
  t.api.data['companies']![0].status = 'approved';
  const ai = (await t.authz.aiContext())!;
  assert.equal(ai.companyId, 'c1');
  assert.ok(!ai.capabilities.includes('delivery:manage-own'));
});
