import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjustmentLines, alreadyApplied, appendAdjustments, automaticReason, describeAdjustment, MAX_ADJUSTMENTS, newRequestId, reasonError } from '../../../core/services/stock-adjustments';
import type { StockAdjustment } from '../../../core/models/product.model';

const ctx = { byUserId: '5', reason: '  Two chairs damaged  ', requestId: 'adj-1', source: 'count' as const, at: '2026-12-09T10:00:00Z' };

test('O19: a reason is required and bounded', () => {
  assert.match(reasonError(''), /Say why/);
  assert.match(reasonError('  ab '), /at least 3/);
  assert.equal(reasonError('Counted the shelves'), '');
  assert.match(reasonError('x'.repeat(201)), /within 200/);
});

test('O19: only the pools that changed get a line, with the trimmed reason', () => {
  const lines = adjustmentLines({ forSale: 10, forRent: 10 }, { forSale: 8, forRent: 10 }, ctx);
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0], { at: ctx.at, byUserId: '5', pool: 'sale', from: 10, to: 8, reason: 'Two chairs damaged', requestId: 'adj-1', source: 'count' });
  assert.equal(adjustmentLines({ forSale: 3, forRent: 3 }, { forSale: 3, forRent: 3 }, ctx).length, 0);
  assert.equal(adjustmentLines({ forSale: 3, forRent: 3 }, { forSale: 4, forRent: 1 }, ctx).length, 2);
});

test('O19: the same request id is applied once', () => {
  const [line] = adjustmentLines({ forSale: 10, forRent: 0 }, { forSale: 8, forRent: 0 }, ctx);
  assert.equal(alreadyApplied([line], 'adj-1'), true);
  assert.equal(alreadyApplied([line], 'adj-2'), false);
  assert.equal(alreadyApplied(undefined, 'adj-1'), false);
  assert.equal(alreadyApplied([line], ''), false);
  assert.equal(appendAdjustments([line], [line]).length, 1, 'a duplicate line is skipped');
});

test('O19: history is append-only and keeps the last 50 lines', () => {
  let history: StockAdjustment[] = [];
  for (let i = 0; i < 60; i++) history = appendAdjustments(history, adjustmentLines({ forSale: i, forRent: 0 }, { forSale: i + 1, forRent: 0 }, { ...ctx, requestId: `r${i}` }));
  assert.equal(history.length, MAX_ADJUSTMENTS);
  assert.equal(history[0].requestId, 'r10');
  assert.equal(history[49].requestId, 'r59');
});

test('O19: request ids differ per click, and the automatic reasons and descriptions read well', () => {
  assert.notEqual(newRequestId('5', 1, 0.1), newRequestId('5', 1, 0.2));
  assert.equal(automaticReason('sale', -2), 'Units taken by a confirmed order');
  assert.match(automaticReason('rent', 2), /given back/);
  assert.equal(describeAdjustment({ ...ctx, pool: 'rent', from: 4, to: 2, reason: 'Repair' } as StockAdjustment), 'For rent: 4 → 2. Repair');
});
