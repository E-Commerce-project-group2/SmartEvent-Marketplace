import assert from 'node:assert/strict';
import test from 'node:test';
import { depositReview, depositTotals, refundOversight } from './money-oversight';

test('AD28-1: deposits are flagged when deducted without inspection, damage without a damaged condition, or still held after return', () => {
  const rows = depositReview([
    { id: '1', rentalNumber: 'R1', companyId: 'A', status: 'returned', pricing: { deposit: 30, depositStatus: 'partially_refunded' }, returnCheck: { conditionAfter: 'Damaged', damageCharge: 10, settlement: { depositHeld: 30, depositDeducted: 10, depositRefund: 20 } } },
    { id: '2', rentalNumber: 'R2', companyId: 'A', status: 'returned', pricing: { deposit: 30, depositStatus: 'forfeited' }, returnCheck: { conditionAfter: '', damageCharge: 30 } },
    { id: '3', rentalNumber: 'R3', companyId: 'A', status: 'completed', pricing: { deposit: 20, depositStatus: 'held' } },
    { id: '4', rentalNumber: 'R4', companyId: 'A', status: 'approved', pricing: { deposit: 0 } },
  ]);
  assert.deepEqual(rows.map((r) => `${r.label}:${r.flags.join(',')}`), ['R2:deducted-without-inspection,damage-without-damaged-condition', 'R3:held-after-return', 'R1:']);
  assert.deepEqual(depositTotals(rows), { held: 20, deducted: 10, refunded: 20, flagged: 2 });
});

test('AD39-1: excess and duplicate refunds, refunds on live transactions and cancelled-but-unrefunded payments are flagged', () => {
  const rows = refundOversight([
    { kind: 'order', id: 'o1', label: 'O1', status: 'cancelled', payment: { amount: 50, status: 'refunded', provider: 'mock', refunds: [{ amount: 50, reason: 'Cancelled by customer' }] } },
    { kind: 'order', id: 'o2', label: 'O2', status: 'cancelled', payment: { amount: 50, status: 'refunded', refunds: [{ amount: 50, reason: 'Cancelled by customer' }, { amount: 50, reason: 'Cancelled by customer' }] } },
    { kind: 'order', id: 'o3', label: 'O3', status: 'cancelled', payment: { amount: 40, status: 'paid' } },
    { kind: 'rental', id: 'r1', label: 'R1', status: 'returned', payment: { amount: 80, status: 'partially_refunded', refunds: [{ amount: 20, reason: 'Deposit returned after equipment return' }] } },
    { kind: 'order', id: 'o4', label: 'O4', status: 'confirmed', payment: { amount: 40, status: 'partially_refunded', refunds: [{ amount: 5, reason: 'Goodwill' }] } },
    { kind: 'order', id: 'o5', label: 'O5', status: 'confirmed', payment: { amount: 40, status: 'paid' } },
    { kind: 'order', id: 'o6', label: 'O6', status: 'confirmed', payment: { amount: 40, status: 'paid', provider: 'stripe' } },
  ]);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r.flags.join(',')]));
  assert.equal(byId['o1'], '');
  assert.equal(byId['o2'], 'excess,duplicate');
  assert.equal(byId['o3'], 'cancelled-without-refund');
  assert.equal(byId['r1'], '', 'a deposit refund after a return is expected');
  assert.equal(byId['o4'], 'refund-on-active-transaction');
  assert.equal('o5' in byId, false, 'nothing to review');
  assert.equal(byId['o6'], 'not-mock');
  assert.equal(rows[0].id, 'o2', 'most flags first');
});
