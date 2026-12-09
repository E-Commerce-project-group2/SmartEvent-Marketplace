import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY_WEIGHTS, computeSupplierQuality, countFinishedTransactions, describeSupplierQuality, disputesAgainst, gradeOf, measureCompletions, measureDeliveries } from './supplier-quality';
import type { SupplierEvidence } from './supplier-quality';

const full: SupplierEvidence = {
  verifiedReviewAverage: 4.6, verifiedReviewCount: 12,
  completedTransactions: 18, supplierCancelledTransactions: 1, customerCancelledTransactions: 1,
  completionsMeasured: 10, completionsOnTime: 9, disputesResolvedAgainst: 0,
};

test('REV10-1: the approved weights add up to 100 and are not changed', () => {
  assert.deepEqual(QUALITY_WEIGHTS, { reviews: 40, success: 25, onTime: 20, cancellations: 10, disputes: 5 });
});

test('REV10-2: the score is the weighted mean of the five normalized metrics, with the approved grade', () => {
  const q = computeSupplierQuality(full);
  assert.equal(q.status, 'scored');
  // reviews 90, success 18/20 = 90, onTime 90, cancellations 100 - 5 = 95, disputes 100
  // 0.4*90 + 0.25*90 + 0.2*90 + 0.1*95 + 0.05*100 = 36 + 22.5 + 18 + 9.5 + 5 = 91
  assert.equal(q.score, 91);
  assert.equal(q.grade, 'excellent');
  assert.equal(describeSupplierQuality(q), '91 / 100 · Excellent');
  assert.deepEqual(computeSupplierQuality(full), q, 'deterministic');
});

test('REV10-3: grade boundaries are 90, 75 and 60', () => {
  assert.deepEqual([gradeOf(100), gradeOf(90), gradeOf(89.9), gradeOf(75), gradeOf(74.9), gradeOf(60), gradeOf(59.9)],
    ['excellent', 'excellent', 'good', 'good', 'fair', 'fair', 'needs_improvement']);
});

test('REV10-4: fewer than five completed transactions or any missing metric gives Insufficient data, never a redistributed score', () => {
  const few = computeSupplierQuality({ ...full, completedTransactions: 4 });
  assert.deepEqual([few.status, few.score], ['insufficient-data', null]);
  assert.match(few.missing.join(), /4 of 5/);
  const noReviews = computeSupplierQuality({ ...full, verifiedReviewAverage: null, verifiedReviewCount: 0 });
  assert.equal(noReviews.status, 'insufficient-data');
  const noDisputeStore = computeSupplierQuality({ ...full, disputesResolvedAgainst: null });
  assert.equal(noDisputeStore.status, 'insufficient-data');
  assert.match(noDisputeStore.missing.join(), /disputes store/);
  assert.equal(computeSupplierQuality({ ...full, completionsMeasured: 0, completionsOnTime: 0 }).status, 'insufficient-data');
  assert.equal(describeSupplierQuality(noReviews), 'Insufficient data');
});

test('REV10-5: only supplier-side cancellations count against the supplier', () => {
  const r = countFinishedTransactions({
    orders: [
      { status: 'completed' }, { status: 'delivered' },
      { status: 'cancelled', customerId: 'c', statusHistory: [{ status: 'cancelled', byUserId: 'c', note: 'Cancelled by customer' }] },
      { status: 'cancelled', customerId: 'c', statusHistory: [{ status: 'cancelled', byUserId: 'owner', note: 'Cancelled by company' }] },
    ],
    rentals: [{ status: 'returned' }, { status: 'rejected' }],
    bookings: [{ status: 'completed' }, { status: 'rejected' }, { status: 'pending' }],
  });
  assert.deepEqual(r, { completed: 4, supplierCancelled: 3, customerCancelled: 1 });
});

test('REV10-6: on-time completion is measured only with a promised and an actual time', () => {
  const r = measureCompletions({
    orders: [
      { status: 'delivered', delivery: { expectedDate: '2026-12-05', deliveredAt: '2026-12-05T18:00:00+03:00' } },
      { status: 'completed', delivery: { expectedDate: '2026-12-05', deliveredAt: '2026-12-06T09:00:00+03:00' } },
      { status: 'delivered', delivery: { expectedDate: null, deliveredAt: '2026-12-06T09:00:00Z' } },
    ],
    rentals: [{ status: 'returned', period: { startDate: '2026-12-01' }, statusHistory: [{ status: 'delivered', at: '2026-12-01T08:00:00+03:00' }] }],
    shipments: [{ status: 'delivered', estimatedDeliveryAt: '2026-12-01T10:00:00Z', deliveredAt: '2026-12-01T11:00:00Z' }],
  });
  assert.deepEqual(r, { measured: 4, onTime: 2 });
  assert.deepEqual(measureDeliveries([{ status: 'pending', estimatedDeliveryAt: 'x', deliveredAt: null }]), { measured: 0, onTime: 0 });
});

test('REV10-7: disputes count against the supplier only when resolved (claim upheld) for that supplier', () => {
  assert.equal(disputesAgainst([{ companyId: 'a', status: 'resolved' }, { companyId: 'a', status: 'rejected' }, { companyId: 'a', status: 'open' }, { companyId: 'b', status: 'resolved' }], 'a'), 1);
});
