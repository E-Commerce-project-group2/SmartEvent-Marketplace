import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileMaster } from './master-order-reconcile';

const totals = { currency: 'JOD', subtotal: 100, discount: 0, deliveryFees: 5, deposit: 20, total: 105 };
const child = (id: string, total?: number) => ({ id, kind: 'order', label: id, status: 'placed', total });

test('children add up to total + deposit', () => {
  const r = reconcileMaster(totals, [child('o1', 40.5), child('r1', 84.5)]);
  assert.equal(r.state, 'match');
});

test('a difference is reported with its size', () => {
  const r = reconcileMaster(totals, [child('o1', 40)]);
  assert.equal(r.state, 'mismatch');
  if (r.state === 'mismatch') assert.equal(r.difference, -85);
});

test('missing totals or children are unknown, never a match', () => {
  assert.equal(reconcileMaster(totals, []).state, 'unknown');
  assert.equal(reconcileMaster(totals, [child('o1')]).state, 'unknown');
  assert.equal(reconcileMaster(undefined, [child('o1', 1)]).state, 'unknown');
});

test('mixed checkout: unpaid service requests are listed but never added to the paid total', () => {
  const totals = { currency: 'JOD', subtotal: 100, discount: 0, deliveryFees: 0, deposit: 20, total: 100 };
  const r = reconcileMaster(totals, [
    { id: 'o', kind: 'order', label: 'ORD', status: 'placed', total: 40, paymentStatus: 'paid' },
    { id: 'r', kind: 'rental', label: 'RNT', status: 'pending', total: 80, paymentStatus: 'paid' },
    { id: 'b', kind: 'booking', label: 'BK', status: 'pending', total: 500, paymentStatus: 'request, not paid' },
  ]);
  assert.deepEqual(r, { state: 'match', expected: 120, children: 120, requests: 1 });
});

test('a checkout with only service requests cannot be reconciled as paid', () => {
  const totals = { currency: 'JOD', subtotal: 0, discount: 0, deliveryFees: 0, deposit: 0, total: 0 };
  assert.equal(reconcileMaster(totals, [{ id: 'b', kind: 'booking', label: 'BK', status: 'pending', total: 5 }]).state, 'unknown');
});

test('a service booking paid later counts with its paid amount once the master totals include its allocation', () => {
  // Checkout: order 40 + rental 80 (deposit 20 inside). Booking paid later: 30 service + 5 delivery = 35, added by addAllocation.
  const totals = { currency: 'JOD', subtotal: 135, discount: 0, deliveryFees: 0, deposit: 20, total: 135 };
  const r = reconcileMaster(totals, [
    { id: 'o', kind: 'order', label: 'ORD', status: 'placed', total: 40, paymentStatus: 'paid' },
    { id: 'r', kind: 'rental', label: 'RNT', status: 'approved', total: 80, paymentStatus: 'paid' },
    { id: 'b', kind: 'booking', label: 'BK', status: 'confirmed', total: 35, paymentStatus: 'paid' },
  ]);
  assert.deepEqual(r, { state: 'match', expected: 155, children: 155, requests: 0 });
});

test('a rental date change after checkout is not reported as a mismatch', () => {
  const totals = { currency: 'JOD', subtotal: 60, discount: 0, deliveryFees: 0, deposit: 20, total: 60 };
  // Rental confirmed at 80 (60 rent + 20 deposit), then extended by 2 days (+24): pricing.total is now 104.
  const r = reconcileMaster(totals, [{ id: 'r', kind: 'rental', label: 'RNT', status: 'delivered', total: 104, paymentStatus: 'paid', checkoutChange: 24 }]);
  assert.equal(r.state, 'match');
  const shortened = reconcileMaster(totals, [{ id: 'r', kind: 'rental', label: 'RNT', status: 'approved', total: 68, paymentStatus: 'partially_refunded', checkoutChange: -12 }]);
  assert.equal(shortened.state, 'match');
});
