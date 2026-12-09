import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProductStats, summarize, topRequested } from '../../../core/services/product-stats';
import { chair, day } from './fixtures';

const order = (status: string, items: [string, number][], createdAt = '2026-12-01T10:00:00Z') => ({ status, createdAt, items: items.map(([productId, quantity]) => ({ productId, quantity })) });
const rental = (status: string, productId: string, quantity: number, start = day(2), end = day(5)) => ({ status, productId, quantity, period: { startDate: start, endDate: end } });
const table = chair({ id: '2', name: 'Conference Table', stock: { forSale: 4, forRent: 0 }, quantity: 4, availableQuantity: 4, rental: null, offerType: 'sale' });
const sofa = chair({ id: '3', name: 'Lounge Sofa', sale: null, offerType: 'rent', stock: { forSale: 0, forRent: 0 }, quantity: 0, availableQuantity: 0 });
const products = [chair(), table, sofa];
const byId = (stats: ReturnType<typeof buildProductStats>, id: string) => stats.find((row) => row.productId === id)!;

test('stats: requests count every order and rental that is not cancelled or rejected (same rule as the reports)', () => {
  const stats = buildProductStats(products, [order('placed', [['1', 2]]), order('confirmed', [['1', 3]]), order('cancelled', [['1', 50]])],
    [rental('pending', '1', 4), rental('approved', '1', 1), rental('rejected', '1', 60), rental('cancelled', '1', 70)]);
  const row = byId(stats, '1');
  assert.deepEqual([row.orderRequests, row.rentalRequests, row.requests], [2, 2, 4]);
  assert.deepEqual([row.unitsOrdered, row.unitsRentRequested, row.unitsRequested], [5, 5, 10]);
});

test('stats: sold counts confirmed, shipped, delivered and completed orders only; rented now counts delivered and overdue', () => {
  const stats = buildProductStats(products, [order('placed', [['1', 1]]), order('confirmed', [['1', 2]]), order('shipped', [['1', 3]]), order('delivered', [['1', 4]]), order('completed', [['1', 5]])],
    [rental('approved', '1', 1), rental('delivered', '1', 2), rental('overdue', '1', 3), rental('returned', '1', 4), rental('completed', '1', 5)]);
  const row = byId(stats, '1');
  assert.equal(row.unitsSold, 14);
  assert.equal(row.unitsRentedNow, 5);
});

test('stats: rental unit-days use end minus start', () => {
  const row = byId(buildProductStats(products, [], [rental('approved', '1', 10, day(10), day(13)), rental('pending', '1', 1, day(20), day(27))]), '1');
  assert.equal(row.rentalUnitDays, 10 * 3 + 1 * 7);
});

test('stats: several lines of one order on the same product are one request', () => {
  const row = byId(buildProductStats(products, [order('confirmed', [['1', 2], ['1', 3], ['2', 1]])], []), '1');
  assert.deepEqual([row.orderRequests, row.unitsOrdered], [1, 5]);
});

test('stats: other companies, unknown products and invalid quantities are ignored', () => {
  const other = chair({ id: '9', companyId: '2', name: 'Other company chair' });
  const stats = buildProductStats([chair(), other], [order('confirmed', [['9', 5], ['404', 5], ['1', 0], ['1', -2], ['1', 1.5], ['1', 2]])], [], { companyId: '1' });
  assert.equal(stats.length, 1);
  assert.equal(stats[0]!.unitsOrdered, 2);
});

test('stats: "since" keeps orders created and rentals starting on or after that day', () => {
  const orders = [order('confirmed', [['1', 1]], '2026-11-30T23:00:00Z'), order('confirmed', [['1', 2]], '2026-12-01T00:00:00Z')];
  const rentals = [rental('approved', '1', 4, '2026-11-30', '2026-12-02'), rental('approved', '1', 8, '2026-12-01', '2026-12-03')];
  const row = byId(buildProductStats(products, orders, rentals, { since: '2026-12-01' }), '1');
  assert.deepEqual([row.unitsOrdered, row.unitsRentRequested], [2, 8]);
});

test('stats: stock flags follow the inventory page (out = nothing to sell or rent, low = a pool at the limit or below)', () => {
  const stats = buildProductStats([chair(), chair({ id: '4', stock: { forSale: 10, forRent: 2 } }), chair({ id: '5', stock: { forSale: 0, forRent: 0 } }), sofa, table], [], []);
  assert.deepEqual([byId(stats, '1').lowStock, byId(stats, '1').outOfStock], [false, false]);
  assert.deepEqual([byId(stats, '4').lowStock, byId(stats, '4').outOfStock], [true, false]);
  assert.deepEqual([byId(stats, '5').lowStock, byId(stats, '5').outOfStock], [false, true]);
  assert.equal(byId(stats, '3').outOfStock, true);
  assert.equal(byId(stats, '2').stockForRent, 0); // a sale-only product reports no rental stock
});

test('top requested: most units first, then requests, then name; unrequested products are left out; limit applies', () => {
  const stats = buildProductStats(products, [order('confirmed', [['1', 5], ['2', 5]]), order('placed', [['2', 1]])], [rental('pending', '3', 5)]);
  assert.deepEqual(topRequested(stats, 5).map((row) => row.productId), ['2', '1', '3']); // 6 units, then 5 units: 2 requests beats 1 request, then name
  assert.deepEqual(topRequested(stats, 1).map((row) => row.productId), ['2']);
  assert.deepEqual(topRequested(buildProductStats(products, [], []), 5), []);
  assert.deepEqual(topRequested(stats, 0), []);
});

test('summary: totals over the rows', () => {
  const stats = buildProductStats(products, [order('confirmed', [['1', 5], ['2', 2]])], [rental('delivered', '1', 3)]);
  assert.deepEqual(summarize(stats), { products: 3, unitsRequested: 10, unitsSold: 7, unitsRentedNow: 3, stockForSale: 14, stockForRent: 10, outOfStock: 1, lowStock: 0 });
});
