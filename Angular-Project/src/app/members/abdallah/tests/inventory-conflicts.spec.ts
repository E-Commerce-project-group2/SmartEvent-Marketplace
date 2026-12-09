import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventoryConflicts, offerChangeError, saleCountWarning } from '../../../core/services/inventory-conflicts';
import { chair, day, reservation } from './fixtures';

const today = day(0);
const order = (status: string, quantity: number, productId = '1') => ({ status, items: [{ productId, quantity }] });
const codes = (list: ReturnType<typeof inventoryConflicts>) => list.map((c) => c.code);

test('conflicts: a product whose pools cover every promise has none', () => {
  assert.deepEqual(inventoryConflicts(chair(), [order('placed', 4), order('confirmed', 99)], [reservation(day(1), day(3), 6, 'approved')], today), []);
});

test('conflicts: sale and rental pools are separate, so selling out never touches rental availability and vice versa', () => {
  const soldOut = chair({ stock: { forSale: 0, forRent: 10 }, quantity: 10, availableQuantity: 10 });
  assert.deepEqual(inventoryConflicts(soldOut, [order('delivered', 10)], [reservation(day(1), day(3), 10, 'approved')], today), []);
});

test('conflicts: orders waiting for the company need more units than sale stock holds (a warning)', () => {
  const list = inventoryConflicts(chair({ stock: { forSale: 3, forRent: 10 }, quantity: 13, availableQuantity: 13 }), [order('placed', 2), order('placed', 4)], [], today);
  assert.deepEqual(codes(list), ['sale-over-waiting']);
  assert.equal(list[0].level, 'warning');
  assert.match(list[0].message, /6 units are waiting to be confirmed, but sale stock is 3/);
});

test('conflicts: confirmed, shipped and cancelled orders are not waiting, so they are never a conflict', () => {
  const lowStock = chair({ stock: { forSale: 1, forRent: 10 }, quantity: 11, availableQuantity: 11 });
  assert.deepEqual(inventoryConflicts(lowStock, [order('confirmed', 9), order('shipped', 9), order('cancelled', 9)], [], today), []);
});

test('conflicts: active rentals need more units at the same time than rental stock holds (an error)', () => {
  const short = chair({ stock: { forSale: 10, forRent: 4 }, quantity: 14, availableQuantity: 14 });
  const list = inventoryConflicts(short, [], [reservation(day(1), day(5), 3, 'approved'), reservation(day(2), day(4), 2, 'pending')], today);
  assert.deepEqual(codes(list), ['rent-over-active']);
  assert.equal(list[0].level, 'error');
  assert.match(list[0].message, /need 5 units at the same time, but rental stock is 4/);
});

test('conflicts: back-to-back rentals share a day, so they do not add up, and returned or rejected ones do not count', () => {
  const four = chair({ stock: { forSale: 10, forRent: 4 }, quantity: 14, availableQuantity: 14 });
  assert.deepEqual(inventoryConflicts(four, [], [reservation(day(1), day(3), 4, 'approved'), reservation(day(3), day(5), 4, 'approved'), reservation(day(1), day(5), 9, 'rejected'), reservation(day(-9), day(-3), 9, 'returned')], today), []);
});

test('conflicts: an overdue rental keeps holding its units until it is returned', () => {
  const four = chair({ stock: { forSale: 10, forRent: 4 }, quantity: 14, availableQuantity: 14 });
  const list = inventoryConflicts(four, [], [reservation(day(-9), day(-5), 3, 'overdue'), reservation(day(1), day(3), 2, 'approved')], today);
  assert.deepEqual(codes(list), ['rent-over-active']);
});

test('conflicts: a product that no longer offers rent but still has active rentals, or no longer offers sale but has waiting orders, is an error', () => {
  const saleOnly = chair({ rental: null, offerType: 'sale', stock: { forSale: 10, forRent: 0 }, quantity: 10, availableQuantity: 10 });
  const list = inventoryConflicts(saleOnly, [], [reservation(day(1), day(3), 2, 'approved'), reservation(day(2), day(4), 1, 'pending')], today);
  assert.deepEqual(codes(list), ['rent-not-offered']);
  assert.match(list[0].message, /not offered for rent, but 2 rentals \(3 units\) are still active/);
  const rentOnly = chair({ sale: null, offerType: 'rent', stock: { forSale: 0, forRent: 10 }, quantity: 10, availableQuantity: 10 });
  assert.deepEqual(codes(inventoryConflicts(rentOnly, [order('placed', 3)], [], today)), ['sale-not-offered']);
});

test('conflicts: units in a pool the product does not offer, and flat fields that disagree with the pools, are warnings', () => {
  const stray = chair({ sale: null, offerType: 'rent' });
  assert.deepEqual(codes(inventoryConflicts(stray, [], [], today)), ['pool-not-offered']);
  const mismatch = chair({ quantity: 25, availableQuantity: 25 });
  assert.deepEqual(codes(inventoryConflicts(mismatch, [], [], today)), ['flat-fields']);
  assert.deepEqual(codes(inventoryConflicts(chair({ availableQuantity: 21 }), [], [], today)), ['flat-fields']);
});

test('conflicts: errors come before warnings, and other products are ignored', () => {
  const messy = chair({ stock: { forSale: 1, forRent: 2 }, quantity: 3, availableQuantity: 3 });
  const list = inventoryConflicts(messy, [order('placed', 5), order('placed', 50, '2')], [reservation(day(1), day(3), 3, 'approved'), reservation(day(1), day(3), 40, 'approved', '2')], today);
  assert.deepEqual(codes(list), ['rent-over-active', 'sale-over-waiting']);
});

test('offer change: a product cannot stop being for rent while rentals are active, or for sale while orders wait', () => {
  const both = chair();
  const rentals = [reservation(day(1), day(3), 2, 'approved'), reservation(day(2), day(4), 1, 'pending')];
  const orders = [order('placed', 3), order('placed', 2)];
  assert.match(offerChangeError(both, { sale: true, rent: false }, orders, rentals) ?? '', /2 rentals are still active \(3 units\)\. Finish or reject them/);
  assert.match(offerChangeError(both, { sale: false, rent: true }, orders, rentals) ?? '', /2 orders \(5 units\) are waiting for you\. Confirm or cancel them/);
  const both2 = offerChangeError(both, { sale: false, rent: false }, orders, rentals) ?? '';
  assert.match(both2, /rentals are still active/);
  assert.match(both2, /orders \(/);
});

test('offer change: allowed when nothing is promised, when the product keeps the offer, or when it only adds one', () => {
  const both = chair();
  const rentals = [reservation(day(1), day(3), 2, 'approved')];
  const orders = [order('placed', 3)];
  assert.equal(offerChangeError(both, { sale: true, rent: true }, orders, rentals), null);
  assert.equal(offerChangeError(chair({ rental: null, offerType: 'sale' }), { sale: true, rent: true }, orders, rentals), null);
  assert.equal(offerChangeError(both, { sale: true, rent: false }, orders, [reservation(day(1), day(3), 2, 'rejected'), reservation(day(-8), day(-4), 2, 'returned')]), null);
  assert.equal(offerChangeError(both, { sale: false, rent: true }, [order('confirmed', 3), order('delivered', 1), order('cancelled', 1)], rentals), null);
  assert.equal(offerChangeError(both, { sale: true, rent: false }, [], []), null);
});

test('wording: one is "is" and "it", several are "are" and "them"', () => {
  const both = chair();
  assert.match(offerChangeError(both, { sale: true, rent: false }, [], [reservation(day(1), day(3), 1, 'approved')]) ?? '', /1 rental is still active \(1 unit\)\. Finish or reject it before/);
  assert.match(offerChangeError(both, { sale: false, rent: true }, [order('placed', 1)], []) ?? '', /1 order \(1 unit\) is waiting for you\. Confirm or cancel it before/);
  assert.match(saleCountWarning(0, 1), /1 unit is waiting on orders/);
  const one = chair({ stock: { forSale: 0, forRent: 10 }, quantity: 10, availableQuantity: 10 });
  assert.match(inventoryConflicts(one, [order('placed', 1)], [], today)[0].message, /1 unit is waiting to be confirmed, but sale stock is 0/);
});

test('stock correction note: warns when fewer sale units than the waiting orders, and only then', () => {
  assert.match(saleCountWarning(2, 5), /5 units are waiting on orders\. With 2 in sale stock/);
  assert.equal(saleCountWarning(5, 5), '');
  assert.equal(saleCountWarning(9, 5), '');
  assert.equal(saleCountWarning(0, 0), '');
});
