import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionChange, conditionLabel, normalizeCondition } from '../../../core/services/condition';

test('condition: product, return-form and live spellings all read as one grade', () => {
  for (const raw of ['like_new', 'Like new', 'like-new', ' LIKE NEW ']) assert.equal(normalizeCondition(raw), 'like_new', raw);
  assert.equal(normalizeCondition('Damaged'), 'damaged');
  assert.equal(normalizeCondition('good'), 'good');
  assert.equal(normalizeCondition('Fair'), 'fair');
  assert.equal(normalizeCondition('new'), 'new');
});

test('condition: empty or unknown values are not guessed', () => {
  for (const raw of ['', '   ', null, undefined, 'excellent', 'broken']) assert.equal(normalizeCondition(raw as string), null, String(raw));
  assert.equal(conditionLabel(null), 'Not recorded');
  assert.equal(conditionLabel('like_new'), 'Like new');
});

test('condition: before and after compare from best to worst', () => {
  assert.equal(conditionChange('like_new', 'Like new'), 'same');
  assert.equal(conditionChange('like_new', 'Damaged'), 'worse');
  assert.equal(conditionChange('good', 'like_new'), 'better');
  assert.equal(conditionChange('', 'Good'), 'unknown');
  assert.equal(conditionChange('good', 'sparkling'), 'unknown');
});
