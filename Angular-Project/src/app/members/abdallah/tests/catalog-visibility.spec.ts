import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterProducts, ofApprovedCompanies } from '../../../core/services/product-search';
import { toCartProduct } from '../products/cart-product';
import { buildRecord, emptyDraft, validateDraft } from '../../../core/services/product-record';
import type { Product } from '../../../core/models/product.model';
import { chair } from './fixtures';

// INT-03: what customers can see. A product is public only when it is published, active, and its company is approved.

test('catalog: only products of approved companies are listed', () => {
  const products = [chair({ id: '1', companyId: '1' }), chair({ id: '2', companyId: '3' }), chair({ id: '3', companyId: '5' })];
  const approved = new Set(['1']);
  assert.deepEqual(ofApprovedCompanies(products, approved).map((p) => p.id), ['1']);
  assert.deepEqual(ofApprovedCompanies(products, new Set()).map((p) => p.id), []);
});

test('catalog: draft, pending, suspended and archived products and inactive ones are never listed', () => {
  for (const status of ['draft', 'pending', 'suspended', 'archived'] as const) assert.equal(filterProducts([chair({ status })]).length, 0, status);
  assert.equal(filterProducts([chair({ isActive: false })]).length, 0);
  assert.equal(filterProducts([chair()]).length, 1);
});

test('catalog: the cart hand-over gives nothing for a product that is not public', () => {
  for (const status of ['draft', 'pending', 'suspended', 'archived'] as const) assert.equal(toCartProduct(chair({ status })), null, status);
  assert.equal(toCartProduct(chair({ isActive: false })), null);
  assert.equal(toCartProduct(null), null);
  assert.equal(toCartProduct(chair())?.id, '1');
});

test('catalog: a brand-new product, built the same way Add Product saves one, appears after a fresh load', () => {
  // isolated fixtures only: no HTTP call, no live MockAPI record created. Simulates POST then a later GET + the
  // marketplace's own load (ofApprovedCompanies + filterProducts), the same pipeline a real page reload runs.
  const draft = { ...emptyDraft(), name: 'Test Folding Chair', description: 'A sturdy folding chair for events', categoryId: '8', offerType: 'sale' as const, salePrice: 12, stockForSale: 20 };
  assert.deepEqual(validateDraft(draft, 'sale'), {}); // the company sells only; this product matches its mode
  const created = buildRecord(draft, 'company-42') as unknown as Product;
  assert.equal(created.status, 'published'); // emptyDraft()'s default; buildRecord never invents 'pending' or 'draft' on its own
  assert.equal(created.isActive, true);
  const reloaded = ofApprovedCompanies([created], new Set(['company-42']));
  assert.equal(reloaded.length, 1, 'hidden because the company is not in the approved set');
  assert.deepEqual(filterProducts(reloaded).map((p) => p.name), ['Test Folding Chair']);
});

test('catalog: filters narrow the list and an empty result is an empty list, not an error', () => {
  const products = [chair({ id: '1', name: 'Banquet Chair' }), chair({ id: '2', name: 'Stage Light', categoryId: '9', offerType: 'rent', sale: null })];
  assert.deepEqual(filterProducts(products, { text: 'banquet' }).map((p) => p.id), ['1']);
  assert.deepEqual(filterProducts(products, { categoryId: '9' }).map((p) => p.id), ['2']);
  assert.deepEqual(filterProducts(products, { offerType: 'sale' }).map((p) => p.id), ['1']);
  assert.deepEqual(filterProducts(products, { text: 'nothing like this' }), []);
  assert.deepEqual(filterProducts([], { text: 'chair' }), []);
});

test('catalog: Availability filters on the same hasUnits rule the listing badge uses, in stock and out of stock are exact opposites', () => {
  const inStock = chair({ id: '1', stock: { forSale: 5, forRent: 0 } });
  const outOfStock = chair({ id: '2', stock: { forSale: 0, forRent: 0 } });
  const products = [inStock, outOfStock];
  assert.deepEqual(filterProducts(products, { inStockOnly: true }).map((p) => p.id), ['1']);
  assert.deepEqual(filterProducts(products, { outOfStockOnly: true }).map((p) => p.id), ['2']);
  assert.deepEqual(filterProducts(products, {}).map((p) => p.id), ['1', '2'], 'neither flag set: both show');
});

test('catalog: default order (no sort, or sort "newest") puts every in-stock product before every out-of-stock one, each group newest createdAt first', () => {
  const older = chair({ id: '1', stock: { forSale: 5, forRent: 0 }, createdAt: '2026-01-01T00:00:00Z' });
  const newerOut = chair({ id: '2', stock: { forSale: 0, forRent: 0 }, createdAt: '2026-06-01T00:00:00Z' });
  const newerIn = chair({ id: '3', stock: { forSale: 5, forRent: 0 }, createdAt: '2026-06-01T00:00:00Z' });
  const olderOut = chair({ id: '4', stock: { forSale: 0, forRent: 0 }, createdAt: '2026-01-01T00:00:00Z' });
  // Deliberately out of id order and out of createdAt order, so a pass here cannot come from id or input order by coincidence.
  const products = [older, newerOut, newerIn, olderOut];
  assert.deepEqual(filterProducts(products, {}).map((p) => p.id), ['3', '1', '2', '4']);
  assert.deepEqual(filterProducts(products, { sort: 'newest' }).map((p) => p.id), ['3', '1', '2', '4']);
});
