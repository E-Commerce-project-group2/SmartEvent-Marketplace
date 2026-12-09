import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rentalCost } from '../../../features/customer/rentals/rental-estimate';
import { checkBuy, checkRent, rentableOnDate } from '../products/product-rules';
import { cartBuy, cartRent, chair, day, reservation } from './fixtures';

const rent = (quantity: number, start = day(10), end = day(13)) => ({ startDate: start, endDate: end, quantity });

// ---------- price: Product Details and Checkout use the same function ----------

test('rental price: 10 chairs for 3 days is the checkout price (brief method, chair rate)', () => {
  const check = checkRent(chair(), rent(10), [], []);
  assert.equal(check.error, '');
  assert.equal(check.days, 3);
  assert.equal(check.cost?.subtotal, 75); // 10 x 2.5 x 3
  assert.deepEqual(check.cost, rentalCost(chair().rental!, 3, 10, true)); // exactly what the cart checkout computes
});

test('rental price: the weekly rate is applied, so the page never shows more than the checkout charges', () => {
  assert.equal(checkRent(chair(), rent(1, day(10), day(17)), [], []).cost?.subtotal, 13.75); // 7 days, not 17.5
  assert.equal(checkRent(chair(), rent(1, day(10), day(18)), [], []).cost?.subtotal, 16.25); // 1 week + 1 day
  assert.equal(checkRent(chair(), rent(2, day(10), day(24)), [], []).cost?.subtotal, 55); // 2 weeks, 2 units
});

test('rental price: delivery fee and deposit are in the total, like the checkout', () => {
  const product = chair({ rental: { ...chair().rental!, deliveryFee: 5, deposit: 30 } });
  const cost = checkRent(product, rent(2), [], []).cost!;
  assert.equal(cost.subtotal, 15);
  assert.equal(cost.total, 15 + 5 + 30);
  assert.deepEqual(cost, rentalCost(product.rental!, 3, 2, true));
});

// ---------- duration: end date minus start date ----------

test('duration is end minus start: the end day is not charged', () => {
  assert.equal(checkRent(chair(), rent(1, day(5), day(6)), [], []).days, 1);
  assert.equal(checkRent(chair(), rent(1, day(5), day(15)), [], []).days, 10);
});

test('dates: end must be after start, start cannot be in the past, days follow the product terms', () => {
  assert.match(checkRent(chair(), rent(1, day(5), day(5)), [], []).error, /after the start/);
  assert.match(checkRent(chair(), rent(1, day(6), day(5)), [], []).error, /after the start/);
  assert.match(checkRent(chair(), rent(1, day(-1), day(2)), [], []).error, /past/);
  assert.match(checkRent(chair(), rent(1, '', day(2)), [], []).error, /Choose a start and end/);
  assert.match(checkRent(chair(), rent(1, day(1), day(32)), [], []).error, /between 1 and 30 days/); // 31 days > maxDays 30
  assert.equal(checkRent(chair(), rent(1, day(1), day(31)), [], []).error, ''); // exactly 30 days
});

test('quantity: whole number of 1 or more', () => {
  for (const bad of [0, -1, 1.5, NaN]) assert.match(checkRent(chair(), rent(bad), [], []).error, /whole number/);
});

// ---------- rental availability ----------

test('availability: pending, approved and delivered rentals reserve units; finished ones do not', () => {
  for (const status of ['pending', 'approved', 'delivered']) {
    const check = checkRent(chair(), rent(5), [reservation(day(9), day(14), 8, status)], []);
    assert.equal(check.available, 2, status);
    assert.match(check.error, /Only 2 available/);
  }
  for (const status of ['rejected', 'returned', 'cancelled']) {
    assert.equal(checkRent(chair(), rent(10), [reservation(day(9), day(14), 8, status)], []).error, '', status);
  }
});

test('availability: the end date is not occupied, so back-to-back rentals are allowed', () => {
  assert.equal(checkRent(chair(), rent(10, day(10), day(13)), [reservation(day(7), day(10), 10)], []).error, '');
  assert.equal(checkRent(chair(), rent(10, day(10), day(13)), [reservation(day(13), day(15), 10)], []).error, '');
  assert.match(checkRent(chair(), rent(10, day(10), day(13)), [reservation(day(12), day(15), 1)], []).error, /Only 9 available/);
});

test('availability: the busiest day of the period decides', () => {
  const reservations = [reservation(day(10), day(12), 3), reservation(day(11), day(13), 4)]; // 7 units out on day 11
  const check = checkRent(chair(), rent(4), reservations, []);
  assert.equal(check.available, 3);
  assert.match(check.error, /Only 3 available/);
});

test('availability: no rental stock means nothing can be rented', () => {
  const noRent = chair({ stock: { forSale: 10, forRent: 0 } });
  assert.match(checkRent(noRent, rent(1), [], []).error, /No units are available/);
});

test('availability: reservations of other dates do not matter', () => {
  assert.equal(checkRent(chair(), rent(10), [reservation(day(20), day(25), 10)], []).error, '');
});

// ---------- quantities already in the cart ----------

test('cart: rent lines already in the cart on overlapping dates reduce what can be added', () => {
  const cart = [cartRent(day(11), day(14), 7)];
  const check = checkRent(chair(), rent(5), [], cart);
  assert.equal(check.available, 3);
  assert.match(check.error, /Your cart already holds 7/);
  assert.match(check.error, /Only 3 more/);
  assert.equal(checkRent(chair(), rent(3), [], cart).error, '');
});

test('cart: reservations and cart lines add up', () => {
  const check = checkRent(chair(), rent(3), [reservation(day(10), day(13), 4)], [cartRent(day(11), day(14), 4)]);
  assert.equal(check.available, 2);
  assert.match(check.error, /Only 2 more/);
});

test('cart: lines on other dates or for other products are ignored', () => {
  const cart = [cartRent(day(20), day(22), 10), cartRent(day(10), day(13), 10, '99')];
  assert.equal(checkRent(chair(), rent(10), [], cart).error, '');
});

test('cart: the same rental (same product and dates) is not added twice', () => {
  const check = checkRent(chair(), rent(1), [], [cartRent(day(10), day(13), 1)]);
  assert.match(check.error, /already in your cart/);
});

test('cart: buy lines never reduce rental stock (two separate pools)', () => {
  assert.equal(checkRent(chair(), rent(10), [], [cartBuy(10)]).error, '');
});

// ---------- sale stock and the cart ----------

test('sale: the quantity must fit in sale stock', () => {
  assert.equal(checkBuy(chair(), 10, []).error, '');
  assert.match(checkBuy(chair(), 11, []).error, /1 to 10/);
  for (const bad of [0, -2, 2.5, NaN]) assert.match(checkBuy(chair(), bad, []).error, /whole number/);
});

test('sale: units already in the cart count, whatever page added them', () => {
  const cart = [cartBuy(6, '1', 'event-line-1')];
  const check = checkBuy(chair(), 5, cart);
  assert.equal(check.inCart, 6);
  assert.equal(check.remaining, 4);
  assert.match(check.error, /already have 6.*Only 4 more/);
  assert.equal(checkBuy(chair(), 4, cart).error, '');
});

test('sale: the same buy line is not added twice, and other products do not count', () => {
  assert.match(checkBuy(chair(), 1, [cartBuy(1)]).error, /already in your cart/);
  assert.equal(checkBuy(chair(), 10, [cartBuy(10, '99')]).error, '');
});

test('sale: rent lines never reduce sale stock, and a product that is not for sale cannot be bought', () => {
  assert.equal(checkBuy(chair(), 10, [cartRent(day(1), day(3), 10)]).error, '');
  assert.match(checkBuy(chair({ sale: null, stock: { forSale: 0, forRent: 10 } }), 1, []).error, /not for sale/);
});

test('both pools can be used in full at the same time', () => {
  const cart = [cartBuy(10), cartRent(day(10), day(13), 10)];
  assert.equal(checkBuy(chair(), 1, cart).remaining, 0);
  assert.equal(checkRent(chair(), rent(1, day(10), day(13)), [], cart).available, 0);
});

// ---------- PROD-03 event date filter ----------

test('event date: rentable when a unit is free that night, not when every unit is reserved', () => {
  assert.equal(rentableOnDate(chair(), day(10), []), true);
  assert.equal(rentableOnDate(chair(), day(10), [reservation(day(9), day(12), 9)]), true); // 1 unit left
  assert.equal(rentableOnDate(chair(), day(10), [reservation(day(9), day(12), 10)]), false);
  assert.equal(rentableOnDate(chair(), day(10), [reservation(day(9), day(12), 10, 'rejected')]), true);
});

test('event date: the end date of a rental is free again, and the start date is taken', () => {
  assert.equal(rentableOnDate(chair(), day(12), [reservation(day(9), day(12), 10)]), true);
  assert.equal(rentableOnDate(chair(), day(9), [reservation(day(9), day(12), 10)]), false);
});

test('event date: sale-only products, products without rental stock and bad dates do not match', () => {
  assert.equal(rentableOnDate(chair({ rental: null, offerType: 'sale' }), day(10), []), false);
  assert.equal(rentableOnDate(chair({ stock: { forSale: 10, forRent: 0 } }), day(10), []), false);
  assert.equal(rentableOnDate(chair(), '', []), false);
  assert.equal(rentableOnDate(chair(), 'not-a-date', []), false);
});
