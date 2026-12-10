import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUnits, rentUnits, saleUnits, stockSummary } from '../../../core/services/offer-stock';
import { chair } from './fixtures';

/**
 * offer-stock.ts is the one function every listing/search/compare/details decision reads instead of the flat
 * quantity/availableQuantity/isAvailable fields, exactly because those flat fields can disagree with the real
 * nested stock pools (see docs/STOCK-CORRECTION-PREVIEW.md and docs/CONCURRENT-CHANGES-REVIEW.md for live examples
 * of that disagreement). These tests pin down the one function nothing else should bypass.
 */

test('saleUnits: 0 when the product is not for sale, the real pool otherwise', () => {
  assert.equal(saleUnits(chair({ sale: null })), 0);
  assert.equal(saleUnits(chair({ stock: { forSale: 7, forRent: 10 } })), 7);
});

test('rentUnits: 0 when the product is not for rent, the real pool otherwise', () => {
  assert.equal(rentUnits(chair({ rental: null })), 0);
  assert.equal(rentUnits(chair({ stock: { forSale: 10, forRent: 4 } })), 4);
});

test('saleUnits/rentUnits never read the flat quantity/availableQuantity fields, only the nested stock pools', () => {
  // the flat fields say "nothing available"; the nested pools say otherwise. The nested pools must win.
  const stale = chair({ quantity: 0, availableQuantity: 0, isAvailable: false, stock: { forSale: 12, forRent: 5 } });
  assert.equal(saleUnits(stale), 12);
  assert.equal(rentUnits(stale), 5);
});

test('saleUnits/rentUnits treat a negative, fractional or non-numeric stock as 0, never negative', () => {
  assert.equal(saleUnits(chair({ stock: { forSale: -3, forRent: 0 } })), 0);
  assert.equal(saleUnits(chair({ stock: { forSale: 2.9, forRent: 0 } })), 2);
  assert.equal(saleUnits(chair({ stock: { forSale: NaN as never, forRent: 0 } })), 0);
});

test('hasUnits: with no mode, true when either pool has units; both empty is false', () => {
  assert.equal(hasUnits(chair({ stock: { forSale: 0, forRent: 1 } })), true);
  assert.equal(hasUnits(chair({ stock: { forSale: 1, forRent: 0 } })), true);
  assert.equal(hasUnits(chair({ stock: { forSale: 0, forRent: 0 } })), false);
});

test('hasUnits: a mode checks only its own pool, even when the other pool has units', () => {
  const p = chair({ stock: { forSale: 0, forRent: 5 } });
  assert.equal(hasUnits(p, 'sale'), false);
  assert.equal(hasUnits(p, 'rent'), true);
  const q = chair({ stock: { forSale: 5, forRent: 0 } });
  assert.equal(hasUnits(q, 'sale'), true);
  assert.equal(hasUnits(q, 'rent'), false);
});

test('hasUnits: a sale-only or rent-only product never reports units in the pool it does not offer', () => {
  // the pool itself could still hold a stale non-zero number; hasUnits must gate on sale/rental being offered at all
  const saleOnly = chair({ sale: { price: 10, currency: 'JOD' }, rental: null, stock: { forSale: 3, forRent: 9 } });
  assert.equal(hasUnits(saleOnly, 'rent'), false);
  assert.equal(saleUnits(saleOnly), 3);
  assert.equal(rentUnits(saleOnly), 0);
});

test('stockSummary: no units anywhere says so; otherwise names each offered pool with its count', () => {
  assert.equal(stockSummary(chair({ stock: { forSale: 0, forRent: 0 } })), 'No verified units available');
  assert.match(stockSummary(chair({ stock: { forSale: 4, forRent: 6 } })), /4 for sale/);
  assert.match(stockSummary(chair({ stock: { forSale: 4, forRent: 6 } })), /6 for rent/);
  assert.doesNotMatch(stockSummary(chair({ sale: null, stock: { forSale: 0, forRent: 6 } })), /for sale/);
});
