import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterProducts, ofApprovedCompanies } from '../../../core/services/product-search';
import { toCartProduct } from '../products/cart-product';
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

test('catalog: filters narrow the list and an empty result is an empty list, not an error', () => {
  const products = [chair({ id: '1', name: 'Banquet Chair' }), chair({ id: '2', name: 'Stage Light', categoryId: '9', offerType: 'rent', sale: null })];
  assert.deepEqual(filterProducts(products, { text: 'banquet' }).map((p) => p.id), ['1']);
  assert.deepEqual(filterProducts(products, { categoryId: '9' }).map((p) => p.id), ['2']);
  assert.deepEqual(filterProducts(products, { offerType: 'sale' }).map((p) => p.id), ['1']);
  assert.deepEqual(filterProducts(products, { text: 'nothing like this' }), []);
  assert.deepEqual(filterProducts([], { text: 'chair' }), []);
});
