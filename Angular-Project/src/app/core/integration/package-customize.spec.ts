import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../models/product.model';
import { checkPackageBuy, packageCartLines } from '../../members/abdallah/products/package-rules';
import { chair } from '../../members/abdallah/tests/fixtures';
import { customizePackage } from './package-customize';

const items = [{ productId: 'a', quantity: 10 }, { productId: 'b', quantity: 2 }, { productId: 'c', quantity: 1 }];

test('C14-1: quantities change, 0 leaves a product out, untouched products keep the package quantity', () => {
  const c = customizePackage(items, { a: 12, c: 0 });
  assert.deepEqual(c.items, [{ productId: 'a', quantity: 12 }, { productId: 'b', quantity: 2 }]);
  assert.deepEqual([c.changed, c.removed, c.problems], [['a'], ['c'], []]);
});

test('C14-2: products outside the package, fractions, negatives and an empty package are refused', () => {
  assert.deepEqual(customizePackage(items, { z: 1 }).problems, ['Only products that are in this package can be changed.']);
  assert.equal(customizePackage(items, { a: 1.5 }).problems.length, 1);
  assert.equal(customizePackage(items, { a: -1 }).problems.length, 1);
  assert.deepEqual(customizePackage(items, { a: 0, b: '0', c: 0 }).problems, ['Keep at least one product in the package.']);
});

test('C14-3: the customized list goes through the same package rules and cart lines, at the normal prices', () => {
  const products = [
    chair({ id: 'a', companyId: 'co', sale: { price: 3, currency: 'JOD' }, stock: { forSale: 50, forRent: 0 } }),
    chair({ id: 'b', companyId: 'co', sale: { price: 20, currency: 'JOD' }, stock: { forSale: 5, forRent: 0 } }),
    chair({ id: 'c', companyId: 'co', sale: { price: 7, currency: 'JOD' }, stock: { forSale: 5, forRent: 0 } }),
  ] as Product[];
  const custom = customizePackage(items, { a: 12, c: 0 });
  const check = checkPackageBuy(custom.items, products, 'co', 1, []);
  assert.equal(check.error, '');
  const lines = packageCartLines(custom.items, products, 1, 'buy', undefined, '2026-12-09T00:00:00Z');
  assert.deepEqual(lines.map((l) => `${l.productId}x${l.quantity}@${l.unitPriceAtAdd}`), ['ax12@3', 'bx2@20']);
  const tooMany = checkPackageBuy(customizePackage(items, { b: 6 }).items, products, 'co', 1, []);
  assert.notEqual(tooMany.error, '', 'stock is still checked');
  const single = checkPackageBuy(customizePackage(items, { b: 0, c: 0 }).items, products, 'co', 1, []);
  assert.notEqual(single.error, '', 'a package keeps at least two products under the package rules');
});
