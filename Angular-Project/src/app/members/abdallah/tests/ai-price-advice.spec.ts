import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../../../core/models/product.model';
import { toDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { applySuggestion } from '../ai/ai-suggestions';
import { MIN_COMPARABLES, priceAdvice, priceSuggestions } from '../ai/price-advice';
import type { PriceAdviceInput } from '../ai/price-advice';
import { chair } from './fixtures';

const NOW = '2026-12-09';
/** A comparable listing in category 8: daily price, weekly price (null for none) and sale price (null for none). */
const peer = (id: string, daily: number, weekly: number | null, sale: number | null, changes: Partial<Product> = {}): Product =>
  chair({
    id, categoryId: '8',
    rental: daily ? { ...chair().rental!, dailyPrice: daily, weeklyPrice: weekly } : null, offerType: daily && sale ? 'both' : daily ? 'rent' : 'sale',
    sale: sale ? { price: sale, currency: 'JOD' } : null, ...changes,
  });
const market = [peer('11', 2, 11, 30), peer('12', 2.5, 14, 32), peer('13', 3, 16, 36), peer('14', 3.5, 20, 40)];
const input = (changes: Partial<PriceAdviceInput> = {}): PriceAdviceInput => ({
  productId: null, categoryId: '8', offerType: 'both', currentDaily: null, stockForRent: 10, catalog: market, rentals: [], now: NOW, ...changes,
});
const rental = (productId: string, quantity: number, startDate: string, endDate: string, status = 'delivered') => ({ productId, quantity, status, period: { startDate, endDate } });

test('pricing: the daily price is the median of the comparables when there is no rental history', () => {
  const advice = priceAdvice(input());
  assert.equal(advice.daily, 2.75); // median of 2, 2.5, 3, 3.5
  assert.ok(advice.facts.some((f) => /4 comparable listings: 2\.75 JOD/.test(f)));
  assert.ok(advice.facts.some((f) => /No rental history/.test(f)));
});

test('pricing: a well-used item goes up 8%, a barely used one goes down 8%, in between stays at the median', () => {
  const busy = priceAdvice(input({ productId: '1', rentals: [rental('1', 10, '2026-09-10', '2026-12-08')] }));
  assert.equal(busy.daily, 2.97); // 2.75 x 1.08
  const idle = priceAdvice(input({ productId: '1', rentals: [rental('1', 1, '2026-11-01', '2026-11-04')] }));
  assert.equal(idle.daily, 2.53); // 2.75 x 0.92
  const normal = priceAdvice(input({ productId: '1', rentals: [rental('1', 10, '2026-10-10', '2026-11-10')] }));
  assert.equal(normal.daily, 2.75);
  assert.ok(busy.facts.some((f) => /Utilisation in the last 90 days/.test(f)));
});

test('pricing: only the rentals of this product count, and cancelled or rejected ones are ignored', () => {
  const other = priceAdvice(input({ productId: '1', rentals: [rental('99', 10, '2026-09-10', '2026-12-08')] }));
  assert.equal(other.daily, 2.75);
  const dead = priceAdvice(input({ productId: '1', rentals: [rental('1', 10, '2026-09-10', '2026-12-08', 'cancelled'), rental('1', 10, '2026-09-10', '2026-12-08', 'rejected')] }));
  assert.equal(dead.daily, 2.75);
});

test('pricing: fewer than 3 comparables means no suggestion at all, and says how many there are', () => {
  const advice = priceAdvice(input({ catalog: market.slice(0, 2) }));
  assert.deepEqual([advice.daily, advice.weekly, advice.sale], [null, null, null]);
  assert.ok(advice.facts.some((f) => new RegExp(`2 of ${MIN_COMPARABLES} comparable`).test(f)));
  assert.deepEqual(priceSuggestions(toDraft(chair()), advice), []);
  assert.deepEqual(priceAdvice(input({ catalog: [] })).daily, null);
});

test('pricing: comparables are the published, active products of the same real category, never the product itself', () => {
  const noise = [peer('21', 9, 50, 90, { categoryId: '9' }), peer('22', 9, 50, 90, { status: 'draft' }), peer('23', 9, 50, 90, { status: 'archived', isActive: false }), peer('24', 9, 50, 90, { status: 'suspended' }), peer('1', 9, 50, 90)];
  const advice = priceAdvice(input({ productId: '1', catalog: [...market, ...noise] }));
  assert.equal(advice.daily, 2.75);
  assert.equal(advice.sale, 34); // median of 30, 32, 36, 40
});

test('pricing: the sale price is the median of the comparables that are for sale, and needs 3 of them', () => {
  assert.equal(priceAdvice(input()).sale, 34);
  assert.equal(priceAdvice(input({ catalog: [peer('11', 2, 11, 30), peer('12', 2.5, 14, 32), peer('13', 3, 16, null)] })).sale, null);
  assert.equal(priceAdvice(input({ offerType: 'rent' })).sale, null);
});

test('pricing: a sale-only product gets no rental advice and a rental-only product gets no sale advice', () => {
  const saleOnly = priceAdvice(input({ offerType: 'sale' }));
  assert.deepEqual([saleOnly.daily, saleOnly.weekly], [null, null]);
  assert.equal(saleOnly.sale, 34);
  const rentOnly = priceAdvice(input({ offerType: 'rent' }));
  assert.equal(rentOnly.daily, 2.75);
});

test('pricing: the weekly price keeps the typical weekly discount and always stays below 7 days at the daily price', () => {
  const advice = priceAdvice(input());
  assert.ok(advice.weekly !== null && advice.weekly < 2.75 * 7);
  assert.equal(advice.weekly, 15.265); // 2.75 x 7 x 0.793, the median of the four weekly ratios (the engine rounds the median to 3 decimals)
  assert.ok(advice.facts.some((f) => /Weekly price: 4 comparable listings charge about 79%/.test(f)));
  const noDiscount = priceAdvice(input({ catalog: [peer('11', 2, 14, 30), peer('12', 2.5, 18, 32), peer('13', 3, 22, 36)] }));
  assert.equal(noDiscount.weekly, null);
  assert.ok(noDiscount.facts.some((f) => /no weekly discount/.test(f)));
});

test('pricing: no weekly price without at least 3 comparables that have one', () => {
  const advice = priceAdvice(input({ catalog: [peer('11', 2, null, 30), peer('12', 2.5, null, 32), peer('13', 3, null, 36), peer('14', 3.5, 20, 40)] }));
  assert.equal(advice.weekly, null);
  assert.ok(advice.facts.some((f) => /1 of 3 comparable listings have one/.test(f)));
});

test('pricing: the same inputs always give the same advice (nothing random, nothing from a model)', () => {
  const a = priceAdvice(input({ productId: '1', rentals: [rental('1', 10, '2026-09-10', '2026-12-08')] }));
  const b = priceAdvice(input({ productId: '1', rentals: [rental('1', 10, '2026-09-10', '2026-12-08')] }));
  assert.deepEqual(a, b);
});

test('pricing: suggestions are only offered, and every one passes the product price rules when used', () => {
  const draft = { ...toDraft(chair()), dailyPrice: 2, weeklyPrice: null, salePrice: 20 };
  const items = priceSuggestions(draft, priceAdvice(input()));
  assert.deepEqual(items.map((s) => s.field), ['dailyPrice', 'weeklyPrice', 'salePrice']);
  assert.deepEqual(items.map((s) => s.current), ['2', '', '20']);
  assert.equal(draft.dailyPrice, 2); // building the list changed nothing
  let next: ProductDraft = draft;
  for (const s of items) { const r = applySuggestion(next, s, ['8']); assert.equal(r.error, '', s.field); next = r.draft; }
  assert.deepEqual([next.dailyPrice, next.weeklyPrice, next.salePrice], [2.75, 15.265, 34]);
});

test('pricing: a weekly suggestion is refused if the seller keeps a lower daily price than it allows', () => {
  const draft = { ...toDraft(chair()), dailyPrice: 1, weeklyPrice: null };
  const weekly = priceSuggestions(draft, priceAdvice(input())).find((s) => s.field === 'weeklyPrice')!;
  assert.match(applySuggestion(draft, weekly, ['8']).error, /lower than 7 days/); // 15.265 is not below 7 x 1
});
