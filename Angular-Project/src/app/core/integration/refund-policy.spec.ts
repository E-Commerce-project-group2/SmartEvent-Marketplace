import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import { calculateReturnSettlement } from '../../features/customer/rentals/rental-return-settlement';
import { refundMockPayment } from '../../features/customer/cart/mock-refund';
import { REFUND_POLICY, RENTAL_FREE_CANCEL_HOURS, depositStatement, productRefundTerms, refundLedger, refundTotals } from './refund-policy';

const rental = (over: Partial<RentalRecord> = {}): RentalRecord => ({
  id: 'r1', rentalNumber: 'R-1', customerId: 'c', productId: 'p', companyId: 'co', productSnapshot: { name: 'Chair' }, quantity: 1,
  period: { startDate: '2026-12-20', endDate: '2026-12-22' },
  delivery: { method: 'pickup', deliveryDate: null, returnDate: null },
  status: 'approved', statusHistory: [],
  payment: { amount: 50, currency: 'JOD', method: 'card', status: 'paid', transactionRef: 't', provider: 'mock' },
  pricing: { total: 50, currency: 'JOD', deposit: 30, depositStatus: 'held', lateFeePerDay: 5 },
  ...over,
});

test('O39-1: the policy screen states the cancellation window the rental service really applies', () => {
  // rental.service.ts needs the Angular compiler, so the rule is pinned to its source text instead of being called.
  const source = readFileSync('src/app/features/customer/rentals/rental.service.ts', 'utf8');
  assert.ok(source.includes(`handover - now >= ${RENTAL_FREE_CANCEL_HOURS} * 60 * 60 * 1000`), 'canCancelRental still uses the same window');
  assert.ok(source.includes("['pending', 'approved'].includes(rental.status)"), 'and the same statuses');
  assert.ok(REFUND_POLICY.find((p) => p.id === 'rental-cancel')!.text.includes(`${RENTAL_FREE_CANCEL_HOURS} hours`));
  assert.ok(REFUND_POLICY.some((p) => p.id === 'rental-early' && /policy accepted at checkout/i.test(p.text) && /no refund/i.test(p.text) && /deposit excluded/i.test(p.text) && !/waiting/i.test(p.text)), 'decision 7 (approved) is described as earlyReturnRefund applies it');
  assert.ok(REFUND_POLICY.some((p) => p.id === 'mock'));
});

test('O39-2: the ledger lists every mock refund the services wrote, newest first, with totals per kind', () => {
  const order = refundMockPayment({ amount: 40, status: 'paid', provider: 'mock' }, 'order', 'o1', 'Cancelled by customer', '2026-12-01T10:00:00Z')!;
  const rows = refundLedger([
    { kind: 'order', id: 'o1', label: 'O-1', status: 'cancelled', payment: order },
    { kind: 'rental', id: 'r1', label: 'R-1', status: 'returned', payment: { amount: 80, refunds: [{ amount: 20, reason: 'Deposit returned after equipment return', at: '2026-12-05T10:00:00Z' }, { amount: -3, at: 'x' }] } },
    { kind: 'order', id: 'o2', label: 'O-2', status: 'confirmed', payment: null },
  ]);
  assert.deepEqual(rows.map((r) => `${r.label}:${r.amount}`), ['R-1:20', 'O-1:40']);
  assert.deepEqual(refundTotals(rows), { orders: 40, rentals: 20, count: 2 });
});

test('O39-3: product terms show the stored early-return choice but the applied rule stays no refund', () => {
  assert.deepEqual(productRefundTerms({ deposit: 30, lateFeePerDay: 4, earlyReturnPolicy: 'prorated' }), { deposit: 30, lateFeePerDay: 4, earlyReturnStored: 'prorated', earlyReturnApplied: 'no_refund' });
  assert.equal(productRefundTerms(null), null);
});

test('C40-1: the deposit statement follows the settlement the company recorded at the return inspection', () => {
  const r = rental({ status: 'delivered', period: { startDate: '2026-12-01', endDate: '2026-12-03' } });
  const settlement = calculateReturnSettlement(r, '2026-12-05', 15);
  assert.deepEqual([settlement.lateDays, settlement.lateFee, settlement.depositDeducted, settlement.depositRefund, settlement.balanceDue], [2, 10, 25, 5, 0]);
  const st = depositStatement({ status: 'returned', pricing: { deposit: 30, depositStatus: 'partially_refunded' }, returnCheck: { conditionAfter: 'Damaged', damageCharge: 15, settlement } });
  assert.deepEqual([st.stage, st.deducted, st.refunded, st.lateFee, st.damageCharge, st.canDispute], ['partly_refunded', 25, 5, 10, 15, true]);
});

test('C40-2: held, refunded, kept, cancelled and no-deposit rentals each get the right stage and dispute option', () => {
  assert.deepEqual(['held', false], [depositStatement({ status: 'approved', pricing: { deposit: 30, depositStatus: 'held' } }).stage, depositStatement({ status: 'approved', pricing: { deposit: 30, depositStatus: 'held' } }).canDispute]);
  assert.equal(depositStatement({ status: 'returned', pricing: { deposit: 30, depositStatus: 'refunded' } }).stage, 'refunded');
  assert.equal(depositStatement({ status: 'returned', pricing: { deposit: 30, depositStatus: 'forfeited' } }).stage, 'kept');
  const stuck = depositStatement({ status: 'returned', pricing: { deposit: 30, depositStatus: 'held' } });
  assert.deepEqual([stuck.stage, stuck.canDispute], ['held', true], 'held after return is suspicious');
  assert.equal(depositStatement({ status: 'cancelled', pricing: { deposit: 30, depositStatus: 'held' } }).stage, 'not_collected');
  assert.equal(depositStatement({ status: 'approved', pricing: { deposit: 0 } }).stage, 'none');
});
