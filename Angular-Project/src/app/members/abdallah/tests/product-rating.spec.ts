import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratingChanges } from '../../../core/services/product-rating';

test('updateRating: the numbers map onto rating and reviewCount, nothing is recalculated', () => {
  assert.deepEqual(ratingChanges(4.25, 12), { rating: { avg: 4.25, count: 12 }, reviewCount: 12 });
  assert.deepEqual(ratingChanges(0, 0), { rating: { avg: 0, count: 0 }, reviewCount: 0 });
});

test('updateRating: impossible numbers are refused', () => {
  assert.throws(() => ratingChanges(4, -1), /whole number/);
  assert.throws(() => ratingChanges(4, 1.5), /whole number/);
  assert.throws(() => ratingChanges(5.1, 3), /between 0 and 5/);
  assert.throws(() => ratingChanges(-1, 3), /between 0 and 5/);
  assert.throws(() => ratingChanges(Number.NaN, 3), /between 0 and 5/);
  assert.throws(() => ratingChanges(3, 0), /no reviews/);
});
