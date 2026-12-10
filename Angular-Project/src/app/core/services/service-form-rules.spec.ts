import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildServiceImages, cateringMenuSelectionSatisfied } from './service-form-rules.ts';

test('builds multiple trimmed service image URLs while preserving their alt text', () => {
  assert.deepEqual(buildServiceImages([
    { url: ' https://example.com/one.jpg ', alt: ' First view ' },
    { url: '', alt: '' },
    { url: 'https://example.com/two.jpg', alt: '' },
  ]), [
    { url: 'https://example.com/one.jpg', alt: 'First view' },
    { url: 'https://example.com/two.jpg' },
  ]);
});

test('requires a catering menu selection only when menu items are available', () => {
  assert.equal(cateringMenuSelectionSatisfied([{ id: 'meal-1' }], []), false);
  assert.equal(cateringMenuSelectionSatisfied([{ id: 'meal-1' }], ['unknown']), false);
  assert.equal(cateringMenuSelectionSatisfied([{ id: 'meal-1' }], ['meal-1']), true);
  assert.equal(cateringMenuSelectionSatisfied([], []), true);
});
