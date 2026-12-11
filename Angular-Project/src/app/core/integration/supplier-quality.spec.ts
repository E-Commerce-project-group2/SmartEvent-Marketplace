import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY_WEIGHTS, computeSupplierQuality, countFinishedTransactions, describeSupplierQuality, gradeOf, measureCompletions, measureDeliveries, measureRentalCare } from './supplier-quality';
import type { SupplierEvidence } from './supplier-quality';

const full: SupplierEvidence = {
  verifiedReviewAverage: 4.6, verifiedReviewCount: 12,
  completedTransactions: 18, supplierCancelledTransactions: 1, customerCancelledTransactions: 1,
  completionsMeasured: 10, completionsOnTime: 9,
  handoversTotal: 4, handoversRecorded: 4, handoversGoodOrBetter: 3, unsupportedCharges: 1,
};

test('REV10-1: the approved weights add up to 100 and are not changed', () => {
  assert.deepEqual(QUALITY_WEIGHTS, { reviews: 35, success: 20, onTime: 15, cancellations: 10, condition: 10, pricing: 10 });
});

test('REV10-2: the score is the weighted mean of the six normalized metrics, with the approved grade', () => {
  const q = computeSupplierQuality(full);
  assert.equal(q.status, 'scored');
  // reviews 90, success 90, onTime 90, cancellations 95, condition 3/4 = 75, pricing 100 - 1/18 = 94.4
  // (35*90 + 20*90 + 15*90 + 10*95 + 10*75 + 10*94.4) / 100 = 89.44
  assert.equal(q.score, 89.4);
  assert.equal(q.grade, 'good');
  assert.equal(describeSupplierQuality(q), '89.4 / 100 · Good');
  assert.deepEqual(computeSupplierQuality(full), q, 'deterministic');
});

test('REV10-2b: equipment condition is left out only for a supplier with no rental hand-over at all', () => {
  const services = computeSupplierQuality({ ...full, handoversTotal: 0, handoversRecorded: 0, handoversGoodOrBetter: 0 });
  assert.equal(services.status, 'scored');
  // (35*90 + 20*90 + 15*90 + 10*95 + 10*94.4) / 90 = 91.04
  assert.equal(services.score, 91);
  const notRecorded = computeSupplierQuality({ ...full, handoversRecorded: 0, handoversGoodOrBetter: 0 });
  assert.equal(notRecorded.status, 'insufficient-data');
  assert.match(notRecorded.missing.join(), /equipment condition/);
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

test('REV10-7: condition counts hand-overs, and a damage charge without a recorded worse condition counts against pricing', () => {
  const r = measureRentalCare([
    { status: 'pending' },
    { status: 'delivered', returnCheck: { conditionBefore: 'Like new' } },
    { status: 'returned', returnCheck: { conditionBefore: 'good', conditionAfter: 'Damaged', damageCharge: 20 } },
    { status: 'returned', returnCheck: { conditionBefore: 'Fair', conditionAfter: 'Fair', damageCharge: 15 } },
    { status: 'completed', returnCheck: { conditionAfter: 'Good', damageCharge: 0 } },
  ]);
  assert.deepEqual(r, { handoversTotal: 4, handoversRecorded: 3, handoversGoodOrBetter: 2, unsupportedCharges: 1 });
});
