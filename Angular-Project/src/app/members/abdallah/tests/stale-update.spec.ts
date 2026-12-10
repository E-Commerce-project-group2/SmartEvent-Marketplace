import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStale, staleMessage } from '../products/stale-update';
import { chair } from './fixtures';

test('O13: an unchanged product is fresh, and the message is empty', () => {
  const opened = chair();
  const result = checkStale(opened, chair());
  assert.deepEqual(result, { kind: 'fresh' });
  assert.equal(staleMessage(result), '');
});

test('O13: a deleted product (latest is null) is reported as deleted, with its own message', () => {
  const result = checkStale(chair(), null);
  assert.deepEqual(result, { kind: 'deleted' });
  assert.match(staleMessage(result), /no longer exists/);
});

test('O13: a form field changed elsewhere (price) is named, by its display label, in the message', () => {
  const opened = chair();
  const latest = chair({ sale: { price: 999, currency: 'JOD' } });
  const result = checkStale(opened, latest);
  assert.equal(result.kind, 'changed');
  assert.deepEqual((result as { fields: string[] }).fields, ['sale price']);
  assert.match(staleMessage(result), /sale price/);
  assert.match(staleMessage(result), /unsaved edits will be replaced/);
});

test('O13: several changed fields are all named, in the order the form lists them', () => {
  const opened = chair();
  const latest = chair({ sale: { price: 50, currency: 'JOD' }, stock: { forSale: 2, forRent: opened.stock.forRent } });
  const result = checkStale(opened, latest);
  assert.equal(result.kind, 'changed');
  assert.deepEqual((result as { fields: string[] }).fields, ['sale price', 'sale stock']);
});

test('O13: fields the form never touches (rating, reviews) never block a save', () => {
  const opened = chair();
  const latest = chair({ rating: { avg: 4.8, count: 12 }, reviewCount: 12 });
  assert.deepEqual(checkStale(opened, latest), { kind: 'fresh' });
});

test('O13: a status change the draft\'s own published/draft field does not reflect (suspended) is still caught', () => {
  // toDraft() maps every non-draft status to 'published', so opened and latest agree there; the real status differs
  const opened = chair({ status: 'published' });
  const latest = chair({ status: 'suspended' });
  const result = checkStale(opened, latest);
  assert.equal(result.kind, 'changed');
  assert.deepEqual((result as { fields: string[] }).fields, ['status']);
});

test('O13: a status change the draft field already reports (draft <-> published) is not duplicated', () => {
  const opened = chair({ status: 'published' });
  const latest = chair({ status: 'draft' });
  const result = checkStale(opened, latest);
  assert.equal(result.kind, 'changed');
  assert.deepEqual((result as { fields: string[] }).fields, ['visibility']);
});
