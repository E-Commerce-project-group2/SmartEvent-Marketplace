import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBudgetLedger, paidAmount } from './event-budget-ledger';

const paid = (amount: number, refunds: number[] = []) => ({ status: refunds.length ? 'partially_refunded' : 'paid', currency: 'JOD', amount, refunds: refunds.map((a) => ({ amount: a })) });

test('paidAmount: refunds subtracted, unpaid is 0, unknown currency is unknown', () => {
  assert.equal(paidAmount(paid(100, [30])), 70);
  assert.equal(paidAmount({ status: 'pending', currency: 'JOD', amount: 50 }), 0);
  assert.equal(paidAmount({ status: 'refunded', currency: 'JOD', amount: 50 }), 0);
  assert.equal(paidAmount({ status: 'paid', currency: 'USD', amount: 50 }), undefined);
  assert.equal(paidAmount(null), undefined);
});

test('the five kinds are separated and the remaining budget is exact', () => {
  const l = buildBudgetLedger({
    budgetJod: 1000,
    orders: [{ label: 'O1', status: 'placed', payment: paid(120.5) }],
    rentals: [{ label: 'R1', status: 'approved', payment: paid(200, [50]) }],
    bookings: [
      { label: 'DJ', status: 'confirmed', pricing: { total: 300, currency: 'JOD' } },
      { label: 'Cake', status: 'pending', pricing: { total: 80, currency: 'JOD' } },
      { label: 'Old', status: 'cancelled', pricing: { total: 999, currency: 'JOD' } },
    ],
    acceptedQuotes: [{ label: 'Q1', currency: 'JOD', items: [{ subtotal: 100 }, { subtotal: 25.25 }] }],
  });
  assert.deepEqual([l.paid, l.confirmed, l.quoted, l.estimated, l.outstanding], [270.5, 300, 125.25, 80, 300]);
  assert.equal(l.remaining, 304.25);
  assert.equal(l.remainingIfAllAccepted, 224.25);
  assert.deepEqual(l.unknown, []);
});

test('unknown amounts are listed, never counted as zero', () => {
  const l = buildBudgetLedger({ budgetJod: 100, orders: [{ label: 'O1', status: 'placed', payment: { status: 'paid', currency: 'USD', amount: 5 } }], rentals: [],
    bookings: [{ label: 'B1', status: 'pending' }], acceptedQuotes: [{ label: 'Q', currency: 'EUR', items: [] }] });
  assert.deepEqual(l.unknown, ['O1', 'B1', 'Q']);
  assert.equal(l.remaining, 100);
});
