import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paidRevenue } from './paid-revenue';

const pay = (amount: number, refunds: { amount: number; reason?: string }[] = [], status = 'paid') => ({ amount, currency: 'JOD', status, refunds });

test('an order without refunds is fully revenue', () => {
  assert.equal(paidRevenue(pay(120)), 120);
});

test('the rental deposit is never revenue, returned or not', () => {
  assert.equal(paidRevenue(pay(200), 50), 150);
  assert.equal(paidRevenue(pay(200, [{ amount: 50, reason: 'Deposit returned after equipment return' }], 'partially_refunded'), 50), 150);
});

test('an early-return refund lowers revenue even while the deposit is still held (regression)', () => {
  // Old formula: 200 - max(50, 30) = 150. The supplier kept only 120 of rent.
  assert.equal(paidRevenue(pay(200, [{ amount: 30, reason: 'Early return refund' }], 'partially_refunded'), 50), 120);
});

test('deposit return and early-return refund together', () => {
  const p = pay(200, [{ amount: 50, reason: 'Deposit returned after equipment return' }, { amount: 30, reason: 'Early return refund' }], 'partially_refunded');
  assert.equal(paidRevenue(p, 50), 120);
});

test('a partly kept deposit (damage) is still not counted as rent revenue', () => {
  const p = pay(200, [{ amount: 20, reason: 'Deposit returned after equipment return' }], 'partially_refunded');
  assert.equal(paidRevenue(p, 50), 150);
});

test('refunded, unpaid, non-JOD or malformed payments give 0', () => {
  assert.equal(paidRevenue(pay(100, [{ amount: 100, reason: 'Order cancelled' }], 'refunded')), 0);
  assert.equal(paidRevenue({ amount: 100, currency: 'USD', status: 'paid' }), 0);
  assert.equal(paidRevenue({ amount: Number.NaN, currency: 'JOD', status: 'paid' }), 0);
  assert.equal(paidRevenue(null), 0);
});

test('revenue never goes below 0 or above the cash kept', () => {
  assert.equal(paidRevenue(pay(40, [{ amount: 35, reason: 'Rental dates changed' }], 'partially_refunded'), 50), 0);
});
