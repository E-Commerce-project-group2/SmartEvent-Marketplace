import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStockChange, applyStockCount, LOW_STOCK_LIMIT, lowStockAlerts, peakRentalDemand, rentStockError,
  unitsRentedOut, unitsReserved, unitsSold, unitsWaiting,
} from '../../../core/services/stock-rules';
import { day, reservation } from './fixtures';

const order = (status: string, quantity: number, productId = '1') => ({ status, items: [{ productId, quantity }] });
const levels = (forSale: number, forRent: number, availableQuantity = forSale + forRent) => ({ forSale, forRent, quantity: forSale + forRent, availableQuantity });

// ---------- sold, rented, reserved (calculated from orders and rentals) ----------

test('sold: only confirmed, shipped, delivered and completed orders count', () => {
  const orders = [order('confirmed', 2), order('shipped', 3), order('delivered', 4), order('completed', 5), order('placed', 7), order('cancelled', 11)];
  assert.equal(unitsSold(orders, '1'), 14);
  assert.equal(unitsWaiting(orders, '1'), 7);
});

test('sold: other products and several lines on one order are handled', () => {
  const orders = [{ status: 'confirmed', items: [{ productId: '1', quantity: 2 }, { productId: '2', quantity: 9 }, { productId: '1', quantity: 1 }] }];
  assert.equal(unitsSold(orders, '1'), 3);
  assert.equal(unitsSold(orders, '2'), 9);
  assert.equal(unitsSold(orders, '3'), 0);
});

test('rented now counts delivered and overdue; reserved counts approved and pending', () => {
  const rentals = [
    reservation(day(1), day(3), 2, 'delivered'), reservation(day(1), day(3), 3, 'overdue'),
    reservation(day(5), day(7), 4, 'approved'), reservation(day(5), day(7), 5, 'pending'),
    reservation(day(5), day(7), 50, 'returned'), reservation(day(5), day(7), 60, 'rejected'), reservation(day(5), day(7), 70, 'cancelled'),
    reservation(day(5), day(7), 80, 'approved', '2'),
  ];
  assert.equal(unitsRentedOut(rentals, '1'), 5);
  assert.equal(unitsReserved(rentals, '1'), 9);
});

// ---------- the busiest moment of the active rentals ----------

test('peak demand: overlapping rentals add up, back-to-back rentals do not', () => {
  const today = day(0);
  assert.equal(peakRentalDemand([reservation(day(1), day(5), 3), reservation(day(3), day(8), 4)], '1', today), 7);
  assert.equal(peakRentalDemand([reservation(day(1), day(5), 3), reservation(day(5), day(8), 4)], '1', today), 4);
});

test('peak demand: finished, rejected, returned and other-product rentals are ignored', () => {
  const rentals = [
    reservation(day(-10), day(-5), 9), reservation(day(1), day(5), 9, 'rejected'), reservation(day(1), day(5), 9, 'returned'),
    reservation(day(1), day(5), 9, 'approved', '2'),
  ];
  assert.equal(peakRentalDemand(rentals, '1', day(0)), 0);
});

test('peak demand: a rental that is running now counts from today; an overdue rental keeps its units', () => {
  assert.equal(peakRentalDemand([reservation(day(-3), day(2), 6, 'delivered')], '1', day(0)), 6);
  assert.equal(peakRentalDemand([reservation(day(-9), day(-5), 6, 'overdue'), reservation(day(10), day(12), 2)], '1', day(0)), 8);
});

test('rental stock cannot be set below the units active rentals need at once', () => {
  const rentals = [reservation(day(1), day(5), 6, 'approved'), reservation(day(2), day(4), 3, 'pending')];
  assert.match(rentStockError(8, rentals, '1', day(0)), /cannot go below 9/);
  assert.equal(rentStockError(9, rentals, '1', day(0)), '');
  assert.equal(rentStockError(0, [], '1', day(0)), '');
});

// ---------- stock changes: two separate pools, never below zero ----------

test('approving an order takes units from sale stock only', () => {
  const next = applyStockChange(levels(10, 10), 'sale', -4);
  assert.equal(next.forSale, 6);
  assert.equal(next.forRent, 10); // the rental pool is untouched
  assert.equal(next.quantity, 16);
  assert.equal(next.availableQuantity, 16);
  assert.equal(next.isAvailable, true);
});

test('a change in the rental pool does not touch sale stock', () => {
  const next = applyStockChange(levels(10, 10), 'rent', -3);
  assert.deepEqual([next.forSale, next.forRent, next.quantity], [10, 7, 17]);
});

test('approval cannot exceed stock: one unit too many is refused and nothing changes', () => {
  const stock = levels(10, 10);
  assert.doesNotThrow(() => applyStockChange(stock, 'sale', -10));
  assert.throws(() => applyStockChange(stock, 'sale', -11), /not enough units in sale stock/);
  assert.throws(() => applyStockChange(levels(0, 10), 'sale', -1), /not enough units in sale stock/); // rental units cannot be sold
  assert.throws(() => applyStockChange(levels(10, 0), 'rent', -1), /not enough units in rental stock/);
  assert.deepEqual(stock, levels(10, 10));
});

test('cancelling a confirmed order gives the units back to sale stock', () => {
  const sold = applyStockChange(levels(10, 10), 'sale', -4);
  const back = applyStockChange(sold, 'sale', 4);
  assert.deepEqual([back.forSale, back.forRent, back.quantity, back.availableQuantity], [10, 10, 20, 20]);
});

test('the last unit makes the product unavailable', () => {
  const next = applyStockChange(levels(1, 0), 'sale', -1);
  assert.deepEqual([next.forSale, next.quantity, next.availableQuantity, next.isAvailable], [0, 0, 0, false]);
});

test('a change must be a whole number of units, not zero', () => {
  for (const bad of [0, 1.5, NaN]) assert.throws(() => applyStockChange(levels(10, 10), 'sale', bad), /whole number/);
});

// ---------- counting the shelves keeps the flat fields in step ----------

test('stock count: Banquet Chair 10 for sale + 10 for rent is quantity 20 and 20 available', () => {
  const next = applyStockCount(levels(10, 0), 10, 10);
  assert.deepEqual(next, { forSale: 10, forRent: 10, quantity: 20, availableQuantity: 20, isAvailable: true });
});

test('stock count: units that are already taken stay out of the available count', () => {
  const next = applyStockCount({ forSale: 6, forRent: 10, quantity: 20, availableQuantity: 16 }, 6, 12); // 4 units already taken
  assert.equal(next.quantity, 18);
  assert.equal(next.availableQuantity, 14);
});

test('stock count: whole numbers of 0 or more only', () => {
  for (const [sale, rent] of [[-1, 0], [0, -1], [1.5, 0], [0, NaN]]) assert.throws(() => applyStockCount(levels(1, 1), sale!, rent!), /whole number/);
  assert.deepEqual(applyStockCount(levels(1, 1), 0, 0), { forSale: 0, forRent: 0, quantity: 0, availableQuantity: 0, isAvailable: false });
});

// ---------- INV-03: when does a pool alert? ----------

const both = { sale: true, rent: true };
const pools = (forSale: number, forRent: number) => ({ forSale, forRent });

test('low stock rule: alerts on falling to the limit or below, and again on running out', () => {
  assert.equal(LOW_STOCK_LIMIT, 3);
  assert.deepEqual(lowStockAlerts(pools(4, 10), pools(3, 10), both), [{ pool: 'sale', units: 3 }]);
  assert.deepEqual(lowStockAlerts(pools(10, 10), pools(1, 10), both), [{ pool: 'sale', units: 1 }]);
  assert.deepEqual(lowStockAlerts(pools(3, 10), pools(0, 10), both), [{ pool: 'sale', units: 0 }]);
  assert.deepEqual(lowStockAlerts(pools(1, 10), pools(0, 10), both), [{ pool: 'sale', units: 0 }]);
});

test('low stock rule: no alert while staying low, when rising, or when still above the limit', () => {
  assert.deepEqual(lowStockAlerts(pools(3, 10), pools(2, 10), both), []);
  assert.deepEqual(lowStockAlerts(pools(2, 10), pools(5, 10), both), []);
  assert.deepEqual(lowStockAlerts(pools(10, 10), pools(4, 10), both), []);
  assert.deepEqual(lowStockAlerts(pools(0, 10), pools(0, 10), both), []);
});

test('low stock rule: each pool is judged on its own and only offered pools alert', () => {
  assert.deepEqual(lowStockAlerts(pools(10, 5), pools(2, 1), both), [{ pool: 'sale', units: 2 }, { pool: 'rent', units: 1 }]);
  assert.deepEqual(lowStockAlerts(pools(10, 5), pools(2, 1), { sale: true, rent: false }), [{ pool: 'sale', units: 2 }]);
  assert.deepEqual(lowStockAlerts(pools(10, 5), pools(2, 1), { sale: false, rent: false }), []);
});
