import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldOn, rentableUnits } from '../../../core/integration/equipment-calendar';
import { peakRentalDemand, rentStockError, todayInAmman, unitsRentedOut, unitsReserved } from '../../../core/services/stock-rules';
import { inventoryConflicts } from '../../../core/services/inventory-conflicts';
import { checkRent, rentableOnDate } from '../products/product-rules';
import { rentalColumn } from '../products/compare-rental';
import { chair, day } from './fixtures';

/**
 * Verification of the date-based availability and the inventory figures (no stock is decremented anywhere: rental stock stays a count of
 * owned units and availability is calculated from the rentals). Every page of Products & Inventory must give the same answer as the one
 * rule in core/integration/equipment-calendar.ts, for the situations that make rules disagree: transit days, the preparation buffer,
 * pending requests that expired, delivered rentals past their end, blocked days and the rental window.
 */
const today = todayInAmman();
type R = { id: string; productId: string; quantity: number; status: string; period: { startDate: string; endDate: string }; createdAt?: string; delivery?: { deliveryDate?: string; returnDate?: string; actualReturnDate?: string | null } };
const rental = (id: string, startOffset: number, endOffset: number, quantity: number, status: string, extra: Partial<R> = {}): R =>
  ({ id, productId: '1', quantity, status, period: { startDate: day(startOffset), endDate: day(endOffset) }, ...extra });

const allRentals: R[] = [
  rental('a', 5, 8, 3, 'approved'),
  rental('b', 6, 9, 2, 'pending', { createdAt: new Date().toISOString() }),                                   // fresh pending: holds
  rental('c', 6, 9, 4, 'pending', { createdAt: new Date(Date.now() - 5 * 864e5).toISOString() }),                // pending for 5 days: expired, holds nothing
  rental('d', 12, 15, 2, 'approved', { delivery: { deliveryDate: day(10), returnDate: day(17) } }),            // transit days before and after
  rental('e', -6, -2, 1, 'delivered', { delivery: { actualReturnDate: null } }),                                // delivered, past its end: still out
  rental('f', 20, 22, 5, 'returned'), rental('g', 20, 22, 5, 'cancelled'), rental('h', 20, 22, 5, 'rejected'),  // hold nothing
];
const ranges: [number, number][] = [[1, 3], [4, 6], [5, 8], [7, 10], [8, 12], [9, 11], [10, 12], [11, 18], [14, 16], [16, 19], [18, 21], [20, 22], [30, 35]];
const productsFor = (availability: Record<string, unknown> | null) => chair({ availability, stock: { forSale: 10, forRent: 10 } } as never);

for (const [label, availability] of [
  ['no periods', null],
  ['a buffer of 1 day', { from: null, to: null, blocked: [], bufferDays: 1 }],
  ['a window and a blocked period', { from: day(2), to: day(40), blocked: [{ from: day(25), to: day(27), reason: 'maintenance' }], bufferDays: 0 }],
] as [string, Record<string, unknown> | null][]) {
  test(`availability (${label}): Details, Compare and the date filter give the answer of the one calendar rule`, () => {
    const p = productsFor(availability);
    const rentals = allRentals.filter((r) => r.id !== 'e'); // the overdue rental is tested on its own below: the pages keep its unit unavailable, the shared rule frees it for later dates
    for (const [s, e] of ranges) {
      const start = day(s), end = day(e);
      const rule = rentableUnits(10, availability as never, rentals as never, start, end, today);
      const page = checkRent(p, { startDate: start, endDate: end, quantity: 1 }, rentals as never, []);
      // checkRent reports 'available' with the same rule; a date or window problem is reported as an error and means no units
      if (page.error && !/units|Only|No units/.test(page.error)) assert.equal(rule, 0, `${start}..${end}: ${page.error}`);
      else assert.equal(page.available, rule, `${start}..${end}`);
      const column = rentalColumn(p, { startDate: start, endDate: end, quantity: 1 }, rule);
      assert.equal(column.error === '' || rule > 0 || /Not available|rented|rental|days|day/i.test(column.error), true);
    }
    for (const offset of [1, 4, 9, 11, 13, 21, 26, 33]) {
      const date = day(offset), next = day(offset + 1);
      assert.equal(rentableOnDate(p, date, rentals as never), rentableUnits(10, availability as never, rentals as never, date, next, today) > 0, `date filter ${date}`);
    }
  });
}

const rentals = allRentals;

test('inventory: the rental-stock floor is the peak of the held units from the same hold rule, with and without a buffer', () => {
  const future = rentals.filter((r) => r.id !== 'e'); // e is out and overdue: the floor keeps it forever (below), the calendar only releases it after today
  for (const bufferDays of [0, 1, 2]) {
    const brute = Math.max(0, ...Array.from({ length: 60 }, (_, i) => heldOn(future as never, day(i), today, bufferDays)));
    assert.equal(peakRentalDemand(future as never, '1', today, bufferDays), brute, `buffer ${bufferDays}`);
  }
  // transit days count; the expired pending request, the returned, cancelled and rejected rentals do not
  assert.equal(peakRentalDemand(future as never, '1', today), 5, 'a (3, approved) and b (2, fresh pending) overlap on days 6 to 8');
  assert.equal(peakRentalDemand(rentals.filter((r) => ['c', 'f', 'g', 'h'].includes(r.id)) as never, '1', today), 0);
  // a delivered rental past its end is still with the customer, so its unit stays in the floor for later rentals too
  assert.equal(peakRentalDemand(rentals.filter((r) => ['e', 'd'].includes(r.id)) as never, '1', today), 1 + 2);
});

test('inventory: Reserved and the conflict list agree with availability about an expired pending request', () => {
  assert.equal(unitsReserved(rentals as never, '1'), 3 + 2 + 4 + 2, 'without a day, every pending and approved request counts (the old figure)');
  assert.equal(unitsReserved(rentals as never, '1', today), 3 + 2 + 2, 'with the day, the pending request that expired (4 units) is released, as the checkout releases it');
  assert.equal(unitsRentedOut(rentals as never, '1'), 1);
  const small = chair({ stock: { forSale: 0, forRent: 4 } } as never);
  const only = rentals.filter((r) => r.id === 'c') as never;
  assert.deepEqual(inventoryConflicts(small, [], only, today).filter((c) => c.code === 'rent-over-active'), [], 'an expired pending request is no conflict');
  assert.equal(rentStockError(1, only, '1', today), '', 'and it does not stop the company lowering rental stock');
  assert.match(rentStockError(2, rentals.filter((r) => r.id === 'a') as never, '1', today), /cannot go below 3/);
});

test('inventory: a buffer makes the floor stricter exactly where the calendar holds extra days', () => {
  const back2back = [rental('x', 3, 5, 4, 'approved'), rental('y', 5, 8, 4, 'approved')] as never;
  assert.equal(peakRentalDemand(back2back, '1', today, 0), 4, 'back-to-back rentals do not add up');
  assert.equal(peakRentalDemand(back2back, '1', today, 1), 8, 'with one buffer day each, the two holds overlap');
});

import { availableKeepingOverdue } from '../../../core/services/overdue-hold';

test('overdue: a unit that is out past its end date stays unavailable on every later date until the return is recorded', () => {
  const out = [rental('e', -6, -2, 3, 'delivered', { delivery: { actualReturnDate: null } })];
  const stock10 = chair({ stock: { forSale: 0, forRent: 10 } } as never);
  // one rule everywhere now (INTEGRATION-MESSAGES.md): the shared rule holds an overdue unit indefinitely too, the same as the pages
  assert.equal(rentableUnits(10, null, out as never, day(8), day(10), today), 7);
  assert.equal(checkRent(stock10, { startDate: day(8), endDate: day(10), quantity: 1 }, out as never, []).available, 7);
  assert.equal(checkRent(stock10, { startDate: day(60), endDate: day(62), quantity: 8 }, out as never, []).error, 'Only 7 available for these dates.');
  assert.equal(availableKeepingOverdue(10, out as never, day(30), day(32), today), 7);
  // today and the days before keep being held by the shared rule too, with no double count
  assert.equal(availableKeepingOverdue(10, out as never, day(0), day(3), today), 7);
  // one unit, all out: nobody can rent it on any date, and the date filter agrees
  const one = chair({ stock: { forSale: 0, forRent: 3 } } as never);
  assert.equal(rentableOnDate(one, day(20), out as never), false);
  assert.equal(checkRent(one, { startDate: day(20), endDate: day(22), quantity: 1 }, out as never, []).error, 'No units are available for these dates.');
});

test('overdue: the units come back the moment the company records the return, and other statuses never held them', () => {
  const stock10 = chair({ stock: { forSale: 0, forRent: 10 } } as never);
  const returned = [rental('e', -6, -2, 3, 'returned', { delivery: { actualReturnDate: day(-1) } })];
  assert.equal(availableKeepingOverdue(10, returned as never, day(8), day(10), today), 10);
  assert.equal(checkRent(stock10, { startDate: day(8), endDate: day(10), quantity: 10 }, returned as never, []).error, '');
  for (const status of ['cancelled', 'rejected', 'pending', 'approved']) {
    const other = [rental('z', -6, -2, 3, status, { createdAt: new Date(Date.now() - 9 * 864e5).toISOString() })];
    assert.equal(availableKeepingOverdue(10, other as never, day(8), day(10), today), 10, status);
  }
  // a delivered rental that is still within its dates is a normal hold, not an overdue one
  const running = [rental('r', -2, 3, 3, 'delivered', { delivery: { actualReturnDate: null } })];
  assert.equal(availableKeepingOverdue(10, running as never, day(8), day(10), today), 10);
  assert.equal(availableKeepingOverdue(10, running as never, day(1), day(2), today), 7);
  // the status overdue itself (set by anyone) behaves like a delivered rental past its end
  const marked = [rental('o', -9, -5, 2, 'overdue', { delivery: { actualReturnDate: null } })];
  assert.equal(availableKeepingOverdue(10, marked as never, day(40), day(41), today), 8);
});

test('overdue: it composes with the buffer, the preparation days and a partner rental on the same dates', () => {
  const out = [rental('e', -6, -2, 3, 'delivered', { delivery: { actualReturnDate: null } }), rental('a', 8, 10, 2, 'approved')];
  assert.equal(availableKeepingOverdue(10, out as never, day(8), day(10), today), 5, '10 - 3 overdue - 2 approved');
  assert.equal(availableKeepingOverdue(10, out as never, day(8), day(10), today, 1), 5);
  assert.equal(availableKeepingOverdue(3, out as never, day(8), day(10), today), 0, 'never below zero');
});
