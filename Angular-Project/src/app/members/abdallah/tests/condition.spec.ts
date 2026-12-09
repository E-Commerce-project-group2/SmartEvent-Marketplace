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

import { conditionSuggestion } from '../../../core/services/condition';

const returned = (over: Record<string, unknown> = {}) => ({ id: 'r1', productId: 'p1', status: 'returned', delivery: { actualReturnDate: '2026-12-05' }, returnCheck: { conditionAfter: 'Fair' }, ...over });

test('condition suggestion: a worse return proposes the new grade', () => {
  const s = conditionSuggestion({ id: 'p1', condition: 'like_new' }, [returned()], '2026-12-09');
  assert.deepEqual(s, { rentalId: 'r1', returnedOn: '2026-12-05', current: 'like_new', found: 'fair', proposed: 'fair' });
});

test('condition suggestion: damaged is proposed as fair, and nothing once the listing is already fair', () => {
  const damaged = returned({ returnCheck: { conditionAfter: 'Damaged' } });
  assert.equal(conditionSuggestion({ id: 'p1', condition: 'good' }, [damaged], '2026-12-09')?.proposed, 'fair');
  assert.equal(conditionSuggestion({ id: 'p1', condition: 'good' }, [damaged], '2026-12-09')?.found, 'damaged');
  assert.equal(conditionSuggestion({ id: 'p1', condition: 'fair' }, [damaged], '2026-12-09'), null);
});

test('condition suggestion: same, better, old, unreturned, other products and unknown values suggest nothing', () => {
  const p = { id: 'p1', condition: 'good' };
  assert.equal(conditionSuggestion(p, [returned({ returnCheck: { conditionAfter: 'Good' } })], '2026-12-09'), null);
  assert.equal(conditionSuggestion(p, [returned({ returnCheck: { conditionAfter: 'Like new' } })], '2026-12-09'), null);
  assert.equal(conditionSuggestion(p, [returned()], '2027-02-01'), null, 'older than 30 days');
  assert.equal(conditionSuggestion(p, [returned({ status: 'delivered' })], '2026-12-09'), null);
  assert.equal(conditionSuggestion(p, [returned({ productId: 'p2' })], '2026-12-09'), null);
  assert.equal(conditionSuggestion(p, [returned({ returnCheck: { conditionAfter: 'sparkling' } })], '2026-12-09'), null);
  assert.equal(conditionSuggestion({ id: 'p1', condition: '' }, [returned()], '2026-12-09'), null);
  assert.equal(conditionSuggestion(p, [returned({ delivery: { actualReturnDate: null } })], '2026-12-09'), null);
});

test('condition suggestion: only the latest return counts', () => {
  const older = returned({ id: 'r0', delivery: { actualReturnDate: '2026-11-20' }, returnCheck: { conditionAfter: 'Damaged' } });
  const newer = returned({ id: 'r2', delivery: { actualReturnDate: '2026-12-07' }, returnCheck: { conditionAfter: 'Good' } });
  assert.equal(conditionSuggestion({ id: 'p1', condition: 'good' }, [older, newer], '2026-12-09'), null);
});
