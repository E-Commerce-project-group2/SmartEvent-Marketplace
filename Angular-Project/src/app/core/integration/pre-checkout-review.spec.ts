import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preCheckoutFindings, reviewPrompt } from './pre-checkout-review';
import type { ReviewLine } from './pre-checkout-review';

const NOW = Date.parse('2026-12-09T10:00:00Z');
const line = (o: Partial<ReviewLine>): ReviewLine => ({ lineId: 'L1', productId: 'P1', productName: 'Chair', mode: 'buy', quantity: 1, companyId: 'C1', startDate: null, deposit: 0, stockForMode: 100, ...o });

test('PCR-1: no findings for a simple cart', () => {
  assert.deepEqual(preCheckoutFindings([line({})], { L1: 'E1' }, true, NOW), []);
});

test('PCR-2: advisory findings are computed, not invented', () => {
  const f = preCheckoutFindings([
    line({ mode: 'rent', lineId: 'L1', startDate: '2026-12-10', deposit: 20, quantity: 90 }),
    line({ lineId: 'L2', companyId: 'C2' }),
  ], { L1: null, L2: null }, true, NOW).map((x) => x.code);
  assert.deepEqual(f.sort(), ['buy-and-rent', 'deposit', 'most-stock', 'multi-supplier', 'no-event', 'short-notice'].sort());
});

test('PCR-3: the prompt carries only the findings and asks for no action', () => {
  const p = reviewPrompt([{ code: 'deposit', message: 'A refundable deposit of 20.000 JOD is included.' }]);
  assert.match(p, /do not take any action/);
  assert.match(p, /20\.000 JOD/);
});
