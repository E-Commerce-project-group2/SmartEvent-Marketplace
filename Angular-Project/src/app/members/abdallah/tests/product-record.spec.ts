import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecord, emptyDraft, MAX_PRICE, MAX_RENTAL_DAYS, MAX_STOCK, toDraft, validateDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { chair } from './fixtures';

const valid = (changes: Partial<ProductDraft> = {}): ProductDraft => ({ ...toDraft(chair()), ...changes });
const errorsOf = (changes: Partial<ProductDraft>) => Object.keys(validateDraft(valid(changes)));

test('form: the Banquet Chair as it is saved today is valid', () => {
  assert.deepEqual(validateDraft(valid()), {});
});

test('form: an empty new product reports the required fields', () => {
  assert.deepEqual(Object.keys(validateDraft(emptyDraft())).sort(), ['categoryId', 'description', 'name', 'salePrice']);
});

test('form: prices are above 0, within the limit, with at most 3 decimals', () => {
  for (const bad of [0, -1, NaN, MAX_PRICE + 1, 1.2345]) assert.ok(errorsOf({ salePrice: bad }).includes('salePrice'), String(bad));
  for (const bad of [0, -1, 2.5555]) assert.ok(errorsOf({ dailyPrice: bad }).includes('dailyPrice'), String(bad));
  assert.deepEqual(errorsOf({ salePrice: 32.125, dailyPrice: 2.505, weeklyPrice: 13 }), []);
});

test('form: the weekly price must be lower than 7 days at the daily price', () => {
  assert.deepEqual(errorsOf({ dailyPrice: 2.5, weeklyPrice: 17.5 }), ['weeklyPrice']); // equal: no discount
  assert.deepEqual(errorsOf({ dailyPrice: 2.5, weeklyPrice: 20 }), ['weeklyPrice']);
  assert.deepEqual(errorsOf({ dailyPrice: 2.5, weeklyPrice: 17.499 }), []);
  assert.deepEqual(errorsOf({ weeklyPrice: null }), []); // optional
  assert.deepEqual(errorsOf({ weeklyPrice: 0 }), ['weeklyPrice']);
});

test('form: rental days are whole numbers, minimum at least 1, maximum from the minimum up to the limit', () => {
  assert.ok(errorsOf({ minDays: 0 }).includes('minDays'));
  assert.ok(errorsOf({ minDays: 1.5 }).includes('minDays'));
  assert.ok(errorsOf({ minDays: 5, maxDays: 4 }).includes('maxDays'));
  assert.ok(errorsOf({ maxDays: MAX_RENTAL_DAYS + 1 }).includes('maxDays'));
  assert.deepEqual(errorsOf({ minDays: 1, maxDays: MAX_RENTAL_DAYS }), []);
});

test('form: stock is a whole number from 0 to the limit, per pool', () => {
  for (const bad of [-1, 1.5, NaN, MAX_STOCK + 1]) {
    assert.ok(errorsOf({ stockForSale: bad }).includes('stockForSale'), String(bad));
    assert.ok(errorsOf({ stockForRent: bad }).includes('stockForRent'), String(bad));
  }
  assert.deepEqual(errorsOf({ stockForSale: 0, stockForRent: MAX_STOCK }), []);
});

test('form: deposit and delivery fee cannot be negative', () => {
  assert.deepEqual(errorsOf({ deposit: -1 }), ['deposit']);
  assert.deepEqual(errorsOf({ deliveryFee: -0.5 }), ['deliveryFee']);
  assert.deepEqual(errorsOf({ deposit: 30, deliveryFee: 5 }), []);
});

test('form: rental fields are not checked for a sale-only product and sale fields not for a rental-only product', () => {
  assert.deepEqual(errorsOf({ offerType: 'sale', dailyPrice: null, weeklyPrice: 999, stockForRent: -5 }), []);
  assert.deepEqual(errorsOf({ offerType: 'rent', salePrice: null, stockForSale: -5 }), []);
});

test('form: text, category and photos', () => {
  assert.ok(errorsOf({ name: 'ab' }).includes('name'));
  assert.ok(errorsOf({ name: 'x'.repeat(81) }).includes('name'));
  assert.ok(errorsOf({ description: 'short' }).includes('description'));
  assert.ok(errorsOf({ description: 'x'.repeat(2001) }).includes('description'));
  assert.ok(errorsOf({ categoryId: '' }).includes('categoryId'));
  assert.ok(errorsOf({ images: [{ url: 'not a link', alt: '' }] }).includes('images'));
  assert.ok(errorsOf({ images: Array.from({ length: 9 }, () => ({ url: 'https://a.b/c.jpg', alt: '' })) }).includes('images'));
});

test('record: both pools are saved with the flat fields in step, other fields are kept', () => {
  const product = chair({ stock: { forSale: 10, forRent: 10 }, quantity: 20, availableQuantity: 20 });
  const record = buildRecord(toDraft(product), '1', product) as Record<string, any>;
  assert.deepEqual([record['stock'], record['quantity'], record['availableQuantity'], record['isAvailable']], [{ forSale: 10, forRent: 10 }, 20, 20, true]);
  assert.deepEqual([record['salePrice'], record['dailyRentalPrice'], record['weeklyRentalPrice']], [32, 2.5, 13.75]);
  assert.deepEqual([record['sale'].price, record['rental'].dailyPrice, record['rental'].weeklyPrice], [32, 2.5, 13.75]);
});

test('record: a sale-only product has no rental terms and no rental stock', () => {
  const record = buildRecord(valid({ offerType: 'sale', stockForRent: 7 }), '1') as Record<string, any>;
  assert.deepEqual([record['rental'], record['dailyRentalPrice'], record['stock'].forRent, record['quantity']], [null, null, 0, 10]);
});

test('record: units already taken stay out of the available count when the owner edits the totals', () => {
  const product = chair({ quantity: 20, availableQuantity: 15 }); // 5 units taken
  const record = buildRecord(valid({ stockForSale: 10, stockForRent: 12 }), '1', product) as Record<string, any>;
  assert.deepEqual([record['quantity'], record['availableQuantity']], [22, 17]);
});

test('PROD-01: the late fee and the early-return policy are edited in the form and saved in the approved rental fields', () => {
  const base = { ...emptyDraft(), name: 'Gold chair', description: 'Gold banquet chair for events', categoryId: '8', offerType: 'rent' as const, dailyPrice: 2.5, stockForRent: 4 };
  assert.deepEqual(validateDraft(base), {});
  const rental = (buildRecord({ ...base, lateFeePerDay: 1.5, earlyReturnPolicy: 'prorated' }, '1') as { rental: { lateFeePerDay: number; earlyReturnPolicy: string } }).rental;
  assert.deepEqual([rental.lateFeePerDay, rental.earlyReturnPolicy], [1.5, 'prorated']);
  const fresh = (buildRecord(base, '1') as { rental: { lateFeePerDay: number; earlyReturnPolicy: string } }).rental;
  assert.deepEqual([fresh.lateFeePerDay, fresh.earlyReturnPolicy], [0, 'no_refund'], 'the defaults are the ones the platform already assumes');
  assert.match(validateDraft({ ...base, lateFeePerDay: -1 })['lateFeePerDay'], /0 or more/);
  assert.match(validateDraft({ ...base, lateFeePerDay: 1.2345 })['lateFeePerDay'], /3 decimals/);
  assert.match(validateDraft({ ...base, earlyReturnPolicy: 'whatever' as never })['earlyReturnPolicy'], /Choose/);
  assert.equal(toDraft(chair({ rental: { ...(chair().rental as object), lateFeePerDay: 2, earlyReturnPolicy: 'prorated' } } as never)).earlyReturnPolicy, 'prorated');
  assert.equal(toDraft(chair()).lateFeePerDay, 0);
});
