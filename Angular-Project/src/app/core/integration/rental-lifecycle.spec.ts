import assert from 'node:assert/strict';
import test from 'node:test';
import { refundMockPayment } from '../../features/customer/cart/mock-refund';
import { EARLY_RETURN_REASON, checkDateChange, earlyReturnRefund, termsSnapshot } from './rental-lifecycle';

const terms = { dailyPrice: 2, weeklyPrice: 11, minDays: 1, maxDays: 30, deliveryFee: 5, deposit: 30, terms: [] };
const rental = (over: Record<string, unknown> = {}) => ({
  id: 'r1', status: 'delivered', quantity: 10,
  period: { startDate: '2026-12-01', endDate: '2026-12-11' }, // 10 days: 1 week + 3 days = 11 + 6 = 17 per unit
  pricing: { subtotal: 170, terms: termsSnapshot({ ...terms, earlyReturnPolicy: 'prorated' }, '2026-11-30T10:00:00Z') },
  payment: { refunds: [] as { amount: number; reason: string }[] },
  ...over,
});

test('D7-1: the default and any unknown policy are saved as no refund; prorated is kept with the prices', () => {
  assert.equal(termsSnapshot({ ...terms }, 'x').earlyReturnPolicy, 'no_refund');
  assert.equal(termsSnapshot({ ...terms, earlyReturnPolicy: 'full' }, 'x').earlyReturnPolicy, 'no_refund');
  assert.deepEqual(termsSnapshot({ ...terms, earlyReturnPolicy: 'prorated' }, 'x'), { earlyReturnPolicy: 'prorated', dailyPrice: 2, weeklyPrice: 11, minDays: 1, maxDays: 30, acceptedAt: 'x' });
});

test('D7-2: prorated refund = paid subtotal minus the used days at the saved prices; never more than paid, never twice', () => {
  // returned after 3 days: used cost 3 x 2 x 10 = 60, refund 170 - 60 = 110
  assert.deepEqual(earlyReturnRefund(rental(), '2026-12-04'), { policy: 'prorated', unusedDays: 7, refund: 110, reason: '' });
  // 8 days used: weekly price applies to the used days too (11 + 2) x 10 = 130 -> 40
  assert.equal(earlyReturnRefund(rental(), '2026-12-09').refund, 40);
  assert.equal(earlyReturnRefund(rental(), '2026-12-11').refund, 0, 'on time');
  assert.equal(earlyReturnRefund(rental(), '2026-12-01').refund, 170, 'returned on the first day: nothing used');
  const already = rental({ payment: { refunds: [{ amount: 110, reason: EARLY_RETURN_REASON }] } });
  assert.equal(earlyReturnRefund(already, '2026-12-04').refund, 0);
  // the refund goes through the same mock refund helper, capped by what is still refundable
  const pay = refundMockPayment({ provider: 'mock', status: 'paid', amount: 205 }, 'rental', 'r1', EARLY_RETURN_REASON, 'now', 110)!;
  assert.deepEqual([pay.status, pay.refunds!.at(-1)!.amount], ['partially_refunded', 110]);
});

test('D7-3: no_refund snapshots and rentals without a snapshot get no refund, with the reason', () => {
  const r1 = earlyReturnRefund(rental({ pricing: { subtotal: 170, terms: termsSnapshot(terms, 'x') } }), '2026-12-04');
  assert.deepEqual([r1.policy, r1.refund], ['no_refund', 0]);
  const r2 = earlyReturnRefund(rental({ pricing: { subtotal: 170 } }), '2026-12-04');
  assert.equal(r2.refund, 0);
  assert.match(r2.reason, /default/);
});

test('O32-1: date changes revalidate rules and availability and price the difference at the saved prices, no penalty', () => {
  const before = rental({ status: 'approved', period: { startDate: '2027-01-10', endDate: '2027-01-13' }, pricing: { subtotal: 60, terms: termsSnapshot(terms, 'x') } });
  const longer = checkDateChange(before, '2027-01-10', '2027-01-15', null, 10, '2026-12-09');
  assert.deepEqual([longer.problem, longer.newSubtotal, longer.difference], ['', 100, 40]);
  const shorter = checkDateChange(before, '2027-01-11', '2027-01-13', null, 10, '2026-12-09');
  assert.deepEqual([shorter.problem, shorter.difference], ['', -20]);
  assert.match(checkDateChange(before, '2027-01-10', '2027-01-15', null, 9, '2026-12-09').problem, /unavailable/);
  assert.match(checkDateChange(before, '2026-12-01', '2026-12-03', null, 10, '2026-12-09').problem, /past/);
});

test('O32-2: after handover only a later end date is allowed; cancelled or returned rentals cannot change', () => {
  const out = rental({ period: { startDate: '2026-12-05', endDate: '2026-12-12' }, pricing: { subtotal: 110, terms: termsSnapshot(terms, 'x') } });
  assert.match(checkDateChange(out, '2026-12-06', '2026-12-14', null, 10, '2026-12-09').problem, /only the end date/);
  assert.match(checkDateChange(out, '2026-12-05', '2026-12-10', null, 10, '2026-12-09').problem, /early-return/);
  const ext = checkDateChange(out, '2026-12-05', '2026-12-14', null, 10, '2026-12-09');
  // 7 days = 1 week (11) -> 9 days = 11 + 2 x 2 = 15 per unit: 150 - 110 = 40
  assert.deepEqual([ext.problem, ext.difference], ['', 40]);
  assert.match(checkDateChange(rental({ status: 'returned' }), '2026-12-01', '2026-12-20', null, 10, '2026-12-09').problem, /no longer/);
});
