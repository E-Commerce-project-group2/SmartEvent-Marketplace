import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCart, quality } from '../../../features/ai/cart-plan';
import type { Need } from '../../../features/ai/cart-plan';
import type { Product } from '../models/domain.models';

const product = (id: string, category: string, over: Partial<Product> = {}): Product => ({
  id, companyId: '1', name: id, description: '', category, image: '', offerType: 'rent', salePrice: 0, rentPricePerDay: 10, rentPricePerWeek: 0,
  quantity: 0, rentQuantity: 100, deposit: 0, deliveryFee: 0, condition: 'good', rating: 0, reviewCount: 0, sustainability: '', rentalTerms: '', specs: '',
  ...over,
});
const need = (category: string, quantity: number, priority: Need['priority'] = 'must', offer: Need['offer'] = 'rent'): Need => ({ category, quantity, offer, priority });
const START = '2030-05-01';
const END = '2030-05-02'; // one day

const catalog = [
  product('chair-gold', 'Chairs', { rentPricePerDay: 3, rating: 5, reviewCount: 10 }),
  product('chair-basic', 'Chairs', { rentPricePerDay: 1, rating: 3.5, reviewCount: 4 }),
  product('light-pro', 'Lighting', { rentPricePerDay: 40, rating: 4.8, reviewCount: 6 }),
  product('light-small', 'Lighting', { rentPricePerDay: 15, rating: 4, reviewCount: 2 }),
  product('arch', 'Decoration', { rentPricePerDay: 80, rating: 4.5, reviewCount: 3 }),
];

test('AIF-32: without a budget the best rated product of each need is chosen', () => {
  const plan = planCart([need('Chairs', 100), need('Lighting', 2)], catalog, [], START, END, null);
  assert.deepEqual(plan.lines.map((l) => l.product.id), ['chair-gold', 'light-pro']);
  assert.equal(plan.total, 380);
  assert.equal(plan.fits, true);
});

test('AIF-32: a budget swaps to cheaper products until the total fits', () => {
  const plan = planCart([need('Chairs', 100), need('Lighting', 2)], catalog, [], START, END, 200);
  assert.equal(plan.fits, true);
  assert.ok(plan.total <= 200, `total ${plan.total}`);
  // Swapping the lights saves 50 and loses less rating than swapping the chairs, but is not enough alone: both are swapped.
  assert.deepEqual(plan.lines.map((l) => l.product.id), ['chair-basic', 'light-small']);
  assert.equal(plan.total, 130);
});

test('AIF-32: the smallest quality loss is taken first and better products are kept when they fit', () => {
  const plan = planCart([need('Chairs', 100), need('Lighting', 2)], catalog, [], START, END, 330);
  assert.deepEqual(plan.lines.map((l) => l.product.id), ['chair-gold', 'light-small']);
  assert.equal(plan.total, 330);
});

test('AIF-32: nice-to-have items are dropped before the plan fails', () => {
  const plan = planCart([need('Chairs', 100), need('Decoration', 1, 'nice')], catalog, [], START, END, 150);
  assert.equal(plan.fits, true);
  assert.deepEqual(plan.lines.map((l) => l.product.id), ['chair-basic']);
  assert.ok(plan.notes.some((n) => n.includes('Decoration')));
});

test('AIF-32: when the must items cannot fit, the plan says so and gives the lowest possible total', () => {
  const plan = planCart([need('Chairs', 100), need('Lighting', 2)], catalog, [], START, END, 50);
  assert.equal(plan.fits, false);
  assert.equal(plan.cheapestPossible, 130);
});

test('AIF-32: rental days, delivery and stock are counted; deposits stay apart', () => {
  const items = [product('tent', 'Tents', { rentPricePerDay: 100, deliveryFee: 25, deposit: 200, rentQuantity: 1 })];
  const plan = planCart([need('Tents', 2)], items, [], START, '2030-05-04', null);
  assert.equal(plan.lines[0]!.quantity, 1);
  assert.equal(plan.lines[0]!.cost, 325); // 3 days x 100 + 25 delivery
  assert.equal(plan.deposits, 200);
  assert.ok(plan.notes.some((n) => n.startsWith('Only 1 of 2')));
});

test('AIF-32: buying uses the sale price and sale stock; a category with nothing listed is reported', () => {
  const items = [product('desk', 'Other', { offerType: 'sale', salePrice: 50, quantity: 3 })];
  const plan = planCart([need('Other', 2, 'must', 'buy'), need('Stages', 1)], items, [], START, END, null);
  assert.equal(plan.lines[0]!.cost, 100);
  assert.ok(plan.notes.some((n) => n.includes('Stages')));
});

test('AIF-32: quality counts reviews and condition', () => {
  assert.equal(quality({ rating: 4, reviewCount: 0, condition: 'new' }), 3.3);
  assert.equal(quality({ rating: 4, reviewCount: 2, condition: 'fair' }), 4);
});
