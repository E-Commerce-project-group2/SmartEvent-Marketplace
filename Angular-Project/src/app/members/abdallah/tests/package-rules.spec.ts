import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../../../core/models/product.model';
import { rentalCost } from '../../../features/customer/rentals/rental-estimate';
import { checkBuy, checkRent } from '../products/product-rules';
import { checkPackageBuy, checkPackageRent, MAX_PACKAGE_ITEMS, packageCargo, packageCartLines, packageProblems } from '../products/package-rules';
import { cartBuy, cartRent, chair, day, reservation } from './fixtures';

/** Chair: 10 for sale at 32, 10 for rent at 2.5 a day (weekly 13.75), 5 kg, 45 x 48 x 92 cm. */
const chairs = (changes: Partial<Product> = {}): Product => chair({ specs: { ...chair().specs, weight: { value: 5, unit: 'kg' } }, ...changes });
/** Table: 4 for sale at 80, 3 for rent at 10 a day (weekly 60, delivery 5, deposit 20, 1 to 5 days), 25.5 kg, 180 x 75 x 74 cm. */
const table = (changes: Partial<Product> = {}): Product => chair({
  id: '2', name: 'Table', sale: { price: 80, currency: 'JOD' }, stock: { forSale: 4, forRent: 3 }, quantity: 7, availableQuantity: 7,
  rental: { ...chair().rental!, dailyPrice: 10, weeklyPrice: 60, deposit: 20, deliveryFee: 5, minDays: 1, maxDays: 5 },
  specs: { brand: '', material: '', color: '', dimensions: { width: 180, depth: 75, height: 74, unit: 'cm' }, weight: { value: 25.5, unit: 'kg' } },
  ...changes,
});
const products = [chairs(), table()];
const items = [{ productId: '1', quantity: 4 }, { productId: '2', quantity: 1 }]; // 4 chairs and a table
const when = { startDate: day(1), endDate: day(4) }; // 3 days

// ---------- the definition ----------
test('package: needs at least two different products of one company, all published, with whole quantities', () => {
  assert.deepEqual(packageProblems(items, products, '1'), []);
  assert.match(packageProblems([items[0]], products, '1')[0], /at least 2 different products/);
  assert.match(packageProblems([items[0], { productId: '1', quantity: 2 }], products, '1').join(' '), /Banquet Chair is listed twice/);
  assert.match(packageProblems(items, products, '9').join(' '), /belongs to another company/);
  assert.match(packageProblems([items[0], { productId: '99', quantity: 1 }], products, '1').join(' '), /Product 99 was not found/);
  for (const status of ['draft', 'pending', 'suspended', 'archived'] as const) {
    assert.match(packageProblems(items, [chairs({ status }), table()], '1').join(' '), /Banquet Chair is not published/, status);
  }
  assert.match(packageProblems(items, [chairs({ isActive: false }), table()], '1').join(' '), /not published/);
  for (const quantity of [0, -1, 1.5, 10_001]) assert.match(packageProblems([{ productId: '1', quantity }, items[1]], products, '1').join(' '), /whole number from 1 to 10000/, String(quantity));
  const many = Array.from({ length: MAX_PACKAGE_ITEMS + 1 }, (_, i) => ({ productId: String(i), quantity: 1 }));
  assert.match(packageProblems(many, products, '1').join(' '), /at most 20 products/);
});

// ---------- buying ----------
test('package sale: the price is the sum of the components, and availability is the whole packages every component can supply', () => {
  const check = checkPackageBuy(items, products, '1', 1, []);
  assert.equal(check.error, '');
  assert.equal(check.price, 208); // 4 x 32 + 80
  assert.equal(check.available, 2); // 10 chairs / 4 = 2, 4 tables / 1 = 4
  assert.deepEqual(check.lines.map((l) => [l.productId, l.units, l.lineTotal]), [['1', 4, 128], ['2', 1, 80]]);
  assert.equal(checkPackageBuy(items, products, '1', 2, []).price, 416);
});

test('package sale: more packages than the scarcest component allows is refused with that component named', () => {
  const check = checkPackageBuy(items, products, '1', 3, []); // 12 chairs
  assert.match(check.error, /^Banquet Chair: Choose a quantity from 1 to 10\./);
  assert.equal(check.price, null);
  assert.equal(check.available, 2);
});

test('package sale: units already in the cart are taken off the availability, and a product already in the cart is refused', () => {
  const cart = [cartBuy(6, '1')]; // 6 chairs are already in the cart
  const check = checkPackageBuy(items, products, '1', 1, cart);
  assert.equal(check.available, 1); // 4 chairs left -> 1 package
  assert.match(check.error, /Banquet Chair: This product is already in your cart/);
  assert.equal(check.price, null);
});

test('package sale: every component must be for sale, and a count that is not a whole number is refused', () => {
  assert.match(checkPackageBuy(items, [chairs({ sale: null, offerType: 'rent' }), table()], '1', 1, []).error, /Banquet Chair: This product is not for sale/);
  for (const count of [0, -2, 1.5, NaN]) assert.match(checkPackageBuy(items, products, '1', count, []).error, /whole number of 1 or more/, String(count));
  assert.equal(checkPackageBuy(items, products, '1', 0, []).available, 2);
});

// ---------- renting ----------
test('package rental: the cost is what the checkout charges, one rentalCost per component', () => {
  const check = checkPackageRent(items, products, '1', { ...when, count: 1 }, {}, []);
  assert.equal(check.error, '');
  assert.equal(check.days, 3);
  const chairCost = rentalCost(chairs().rental!, 3, 4, true);
  const tableCost = rentalCost(table().rental!, 3, 1, true);
  assert.deepEqual(check.cost, { subtotal: chairCost.subtotal + tableCost.subtotal, deliveryFee: chairCost.deliveryFee + tableCost.deliveryFee, deposit: chairCost.deposit + tableCost.deposit, total: chairCost.total + tableCost.total });
  assert.deepEqual(check.cost, { subtotal: 60, deliveryFee: 5, deposit: 20, total: 85 }); // 4 x 2.5 x 3 + 10 x 3, plus delivery and deposit once for the table
  assert.deepEqual(check.lines.map((l) => [l.productId, l.units, l.total]), [['1', 4, 30], ['2', 1, 55]]);
});

test('package rental: the weekly rate applies to each component from 7 days, as in the checkout', () => {
  const sevenDays = { startDate: day(1), endDate: day(8) };
  const wide = [chairs({ rental: { ...chair().rental!, maxDays: 30 } }), table({ rental: { ...table().rental!, maxDays: 30 } })];
  const check = checkPackageRent(items, wide, '1', { ...sevenDays, count: 1 }, {}, []);
  assert.equal(check.error, '');
  assert.equal(check.days, 7);
  assert.equal(check.cost?.subtotal, 4 * 13.75 + 60); // weekly price per chair and for the table
});

test('package rental: availability is the whole packages every component has free on the dates', () => {
  const reservations = { '1': [reservation(day(2), day(5), 4, 'approved', '1')], '2': [reservation(day(1), day(3), 2, 'pending', '2')] };
  const check = checkPackageRent(items, products, '1', { ...when, count: 1 }, reservations, []);
  assert.equal(check.error, '');
  assert.equal(check.available, 1); // chairs: 6 free -> 1 package; table: 1 free -> 1 package
  const two = checkPackageRent(items, products, '1', { ...when, count: 2 }, reservations, []);
  assert.match(two.error, /^(Banquet Chair|Table): /);
  assert.equal(two.cost, null);
  assert.equal(two.available, 1);
});

test('package rental: rentals that are returned, rejected or cancelled do not hold units, and the end date is free', () => {
  const reservations = {
    '1': [reservation(day(1), day(4), 9, 'returned', '1'), reservation(day(1), day(4), 9, 'rejected', '1'), reservation(day(-3), day(1), 9, 'approved', '1')],
    '2': [reservation(day(1), day(4), 3, 'cancelled', '2')],
  };
  assert.equal(checkPackageRent(items, products, '1', { ...when, count: 1 }, reservations, []).available, 2); // chairs 10 / 4; table 3
});

test('package rental: the rent lines already in the cart count as reserved', () => {
  const cart = [cartRent(day(2), day(6), 8, '1')]; // 8 chairs on overlapping dates, different line id
  const check = checkPackageRent(items, products, '1', { ...when, count: 1 }, {}, cart);
  assert.equal(check.available, 0); // 2 chairs left, a package needs 4
  assert.match(check.error, /Banquet Chair: Your cart already holds 8 for these dates\. Only 2 more can be rented/);
  assert.equal(checkPackageRent(items, products, '1', { ...when, count: 1 }, {}, [cartRent(day(1), day(4), 2, '1')]).error.startsWith('Banquet Chair: This rental is already in your cart'), true);
});

test('package rental: the strictest rental terms of any component decide the dates, and date mistakes name the component', () => {
  const long = checkPackageRent(items, products, '1', { startDate: day(1), endDate: day(11), count: 1 }, {}, []); // 10 days, the table allows 5
  assert.match(long.error, /^Table: Choose a rental period between 1 and 5 days/);
  assert.match(checkPackageRent(items, products, '1', { startDate: day(4), endDate: day(1), count: 1 }, {}, []).error, /^Banquet Chair: End date must be after the start date/);
  assert.match(checkPackageRent(items, products, '1', { startDate: day(-2), endDate: day(1), count: 1 }, {}, []).error, /Start date cannot be in the past/);
  assert.equal(long.available, 0);
});

test('package rental: every component must be for rent', () => {
  assert.match(checkPackageRent(items, [chairs({ rental: null, offerType: 'sale' }), table()], '1', { ...when, count: 1 }, {}, []).error, /Banquet Chair: This product is not for rent/);
});

test('package rental: the cost of a package equals the sum of renting its components one by one', () => {
  for (const count of [1, 2]) {
    const check = checkPackageRent([{ productId: '1', quantity: 2 }, { productId: '2', quantity: 1 }], products, '1', { ...when, count }, {}, []);
    const single = [checkRent(chairs(), { ...when, quantity: 2 * count }, [], []), checkRent(table(), { ...when, quantity: count }, [], [])];
    assert.equal(check.cost?.total, single.reduce((total, c) => total + (c.cost?.total ?? NaN), 0), `count ${count}`);
  }
});

// ---------- cargo ----------
test('package cargo: weight, volume and the longest side come from the components times the count', () => {
  const one = packageCargo(items, products, 1);
  assert.equal(one.totalWeightKg, 45.5); // 4 x 5 + 25.5
  assert.equal(one.longestSideCm, 180);
  assert.equal(one.heaviestPieceKg, 25.5);
  assert.equal(one.pieces, 5);
  const two = packageCargo(items, products, 2);
  assert.equal(two.totalWeightKg, 91);
  assert.equal(two.pieces, 10);
  assert.equal(two.needsManualAssessment, false);
});

test('package cargo: a component without weight or size makes the whole package a manual assessment', () => {
  const missing = packageCargo(items, [chair(), table()], 1); // the plain chair has no weight
  assert.equal(missing.totalWeightKg, null);
  assert.equal(missing.needsManualAssessment, true);
  assert.match(missing.problems[0], /Banquet Chair: Missing: weight/);
});

// ---------- the cart ----------
test('package cart lines: one line per component with the same ids and prices as a single product', () => {
  const buy = packageCartLines(items, products, 2, 'buy', undefined, '2026-12-09T10:00:00Z');
  assert.deepEqual(buy.map((l) => [l.lineId, l.productId, l.mode, l.quantity, l.unitPriceAtAdd, l.rental]), [['buy-1', '1', 'buy', 8, 32, null], ['buy-2', '2', 'buy', 2, 80, null]]);
  const rent = packageCartLines(items, products, 1, 'rent', when);
  assert.deepEqual(rent.map((l) => [l.lineId, l.quantity, l.unitPriceAtAdd, l.rental]), [[`rent-1-${when.startDate}-${when.endDate}`, 4, 2.5, when], [`rent-2-${when.startDate}-${when.endDate}`, 1, 10, when]]);
  assert.ok(rent.every((l) => l.eventId === null));
});

test('package cart lines: they pass the same checks the single-product lines pass', () => {
  const lines = packageCartLines(items, products, 1, 'buy');
  assert.equal(checkBuy(products[0], lines[0].quantity, []).error, '');
  assert.equal(checkBuy(products[1], lines[1].quantity, []).error, '');
  assert.equal(checkPackageBuy(items, products, '1', 1, lines).available, 1); // once added, the cart holds one package
});
