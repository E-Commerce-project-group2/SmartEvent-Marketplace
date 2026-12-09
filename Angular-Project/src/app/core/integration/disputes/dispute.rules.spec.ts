import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyDecision, canMove, decisionProblem, isDisputeRecord, newDisputeProblem } from './dispute.rules';
import type { DisputeRecord, NewDispute } from './dispute.rules';

const input = (o: Partial<NewDispute> = {}): NewDispute => ({ sourceType: 'order', sourceId: 'o1', reason: 'damaged', description: 'Two chairs arrived broken and unusable.', ...o });
const source = { customerId: 'u1', companyId: 'c1', label: 'Order ORD-1', status: 'delivered' };
const dispute = (o: Partial<DisputeRecord> = {}): DisputeRecord => ({
  id: 'd1', customerId: 'u1', companyId: 'c1', sourceType: 'order', sourceId: 'o1', sourceLabel: 'Order ORD-1', reason: 'damaged',
  description: 'x'.repeat(30), status: 'open', resolution: '', history: [], createdAt: '2026-12-01', updatedAt: '2026-12-01', ...o,
});

test('a customer can dispute their own active transaction', () => {
  assert.equal(newDisputeProblem(input(), 'u1', source, []), '');
});

test('refused: someone else\'s or unknown transaction, cancelled ones, short text, bad reason', () => {
  assert.match(newDisputeProblem(input(), 'u2', source, []), /not found/);
  assert.match(newDisputeProblem(input(), 'u1', null, []), /not found/);
  assert.match(newDisputeProblem(input(), 'u1', { ...source, status: 'cancelled' }, []), /cancelled/);
  assert.match(newDisputeProblem(input({ description: 'too short' }), 'u1', source, []), /Describe/);
  assert.match(newDisputeProblem(input({ reason: 'x' as never }), 'u1', source, []), /reason/);
  assert.match(newDisputeProblem(input({ sourceType: 'invoice' as never }), 'u1', source, []), /order, rental or booking/);
});

test('one open dispute per transaction; a closed one does not block a new one', () => {
  assert.match(newDisputeProblem(input(), 'u1', source, [dispute()]), /already/);
  assert.match(newDisputeProblem(input(), 'u1', source, [dispute({ status: 'under_review' })]), /already/);
  assert.equal(newDisputeProblem(input(), 'u1', source, [dispute({ status: 'resolved' })]), '');
});

test('status moves: closed is final, a decision needs a note', () => {
  assert.equal(canMove('open', 'under_review'), true);
  assert.equal(canMove('resolved', 'open'), false);
  assert.equal(canMove('rejected', 'resolved'), false);
  assert.match(decisionProblem(dispute(), 'resolved', ''), /Explain/);
  assert.equal(decisionProblem(dispute(), 'under_review', ''), '');
  assert.match(decisionProblem(dispute({ status: 'resolved' }), 'rejected', 'no way'), /cannot/);
});

test('a decision records the resolution and appends history', () => {
  const next = applyDecision(dispute(), 'resolved', ' Supplier will replace the chairs. ', '2026-12-09');
  assert.equal(next.status, 'resolved');
  assert.equal(next.resolution, 'Supplier will replace the chairs.');
  assert.equal(next.history.length, 1);
  assert.equal(next.history[0].byRole, 'admin');
});

test('malformed records are rejected', () => {
  assert.equal(isDisputeRecord(dispute()), true);
  assert.equal(isDisputeRecord({ ...dispute(), status: 'weird' }), false);
  assert.equal(isDisputeRecord(null), false);
});
