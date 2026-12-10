import assert from 'node:assert/strict';
import test from 'node:test';
import { availableQuantity } from '../../features/customer/rentals/rental-estimate';
import { bufferDaysOf, calendarMonth, heldAvailableQuantity, heldOn, holdWindow, monthRentals } from './equipment-calendar';
import { cleanPeriods, periodsErrors, readPeriods } from '../services/availability-periods';

const today = '2026-12-09';
const rental = (over: Record<string, unknown> = {}) => ({
  id: 'r1', rentalNumber: 'R-1', quantity: 2, status: 'approved',
  period: { startDate: '2026-12-20', endDate: '2026-12-22' },
  delivery: { deliveryDate: null, returnDate: null, actualReturnDate: null },
  ...over,
});

test('ED04-1: the hold covers the outbound and return trip dates on the rental, and nothing else is invented', () => {
  const w = holdWindow(rental({ delivery: { deliveryDate: '2026-12-19', returnDate: '2026-12-23' } }), today)!;
  assert.deepEqual(w, { from: '2026-12-19', to: '2026-12-23', transitBefore: 1, transitAfter: 1, overdue: false });
  const plain = holdWindow(rental(), today)!;
  assert.deepEqual([plain.from, plain.to, plain.transitBefore, plain.transitAfter], ['2026-12-20', '2026-12-22', 0, 0], 'no trip dates: no extra days');
});

test('ED04-2: a delivered unit not yet returned and inspected stays held after its end date, through today', () => {
  const late = holdWindow(rental({ status: 'delivered', period: { startDate: '2026-12-01', endDate: '2026-12-05' } }), today)!;
  assert.equal(late.overdue, true);
  // one rule everywhere (INTEGRATION-MESSAGES.md): an overdue unit with no recorded return stays held
  // indefinitely, the same as Product Details/Compare/the date filter already enforce via overdue-hold.ts
  assert.equal(late.to, '9999-12-31');
  const back = holdWindow(rental({ status: 'delivered', period: { startDate: '2026-12-01', endDate: '2026-12-05' }, delivery: { actualReturnDate: '2026-12-05' } }), today)!;
  assert.equal(back.overdue, false);
  assert.equal(holdWindow(rental({ status: 'returned', returnCheck: {} }), today), null, 'returned means inspected: nothing held');
  assert.equal(holdWindow(rental({ status: 'cancelled' }), today), null);
  assert.equal(holdWindow(rental({ period: { startDate: '2026-12-22', endDate: '2026-12-20' } }), today), null, 'bad dates hold nothing');
});

test('ED04-3: the shared availability counts trip days: a rental overlapping only the return trip is reduced', () => {
  const rentals = [rental({ delivery: { deliveryDate: '2026-12-19', returnDate: '2026-12-23' } })];
  // a 22→23 rental overlaps only the return trip; rental-estimate.availableQuantity (used by cart, checkout, approval) is the same rule
  assert.equal(heldAvailableQuantity(5, rentals, '2026-12-22', '2026-12-23', today), 3);
  assert.equal(availableQuantity(5, rentals, '2026-12-28', '2026-12-29'), heldAvailableQuantity(5, rentals, '2026-12-28', '2026-12-29', today));
  assert.equal(availableQuantity(5, [rental({ period: { startDate: '2027-01-10', endDate: '2027-01-12' }, delivery: { deliveryDate: '2027-01-09', returnDate: '2027-01-13' } })], '2027-01-12', '2027-01-13'), 3, 'availableQuantity counts the return trip day');
  assert.equal(heldAvailableQuantity(5, rentals, '2026-12-23', '2026-12-24', today), 5, 'free again after the return trip');
  assert.equal(heldOn(rentals, '2026-12-19', today), 2);
  assert.equal(heldAvailableQuantity(5, rentals, '2026-12-24', '2026-12-23', today), 0, 'reversed range');
});

test('O17-1: the month view shows held, free, blocked and closed days from the real rentals and the product periods', () => {
  const periods = { from: null, to: '2026-12-30', blocked: [{ from: '2026-12-25', to: '2026-12-26', reason: 'Maintenance' }] };
  const days = calendarMonth(2, periods, [rental({ delivery: { deliveryDate: '2026-12-19', returnDate: null } })], 2026, 12, today);
  assert.equal(days.length, 31);
  const at = (d: string) => days.find((x) => x.date === d)!;
  assert.equal(at('2026-12-18').state, 'free');
  assert.equal(at('2026-12-19').state, 'full');
  assert.deepEqual(at('2026-12-19').rentals, [{ label: 'R-1', transit: true, overdue: false }]);
  assert.equal(at('2026-12-20').rentals[0].transit, false);
  assert.equal(at('2026-12-22').state, 'free', 'end day is free again');
  assert.equal(at('2026-12-25').state, 'blocked');
  assert.match(at('2026-12-25').note, /Maintenance/);
  assert.equal(at('2026-12-30').state, 'closed', 'after the last rentable day');
  const partly = calendarMonth(5, null, [rental()], 2026, 12, today).find((x) => x.date === '2026-12-20')!;
  assert.deepEqual([partly.state, partly.held, partly.free], ['partly', 2, 3]);
});

test('O17-2: the list under the calendar has only rentals that touch the month, in date order', () => {
  const list = monthRentals([
    rental({ id: 'b', period: { startDate: '2026-12-28', endDate: '2027-01-03' } }),
    rental({ id: 'a', period: { startDate: '2026-11-29', endDate: '2026-12-02' } }),
    rental({ id: 'c', period: { startDate: '2027-01-05', endDate: '2027-01-06' } }),
    rental({ id: 'd', status: 'rejected' }),
  ], 2026, 12, today);
  assert.deepEqual(list.map((x) => x.rental.id), ['a', 'b']);
});

test('D28-1: the preparation buffer is added on both sides of every hold and of the requested period', () => {
  const rentals = [rental({ period: { startDate: '2026-12-20', endDate: '2026-12-22' } })];
  assert.deepEqual([holdWindow(rentals[0], today, 2)!.from, holdWindow(rentals[0], today, 2)!.to], ['2026-12-18', '2026-12-24']);
  assert.equal(heldAvailableQuantity(2, rentals, '2026-12-22', '2026-12-23', today, 0), 2, 'no buffer: back-to-back on the end day');
  assert.equal(heldAvailableQuantity(2, rentals, '2026-12-22', '2026-12-23', today, 1), 0, 'buffer 1: the end day is a preparation day');
  assert.equal(heldAvailableQuantity(2, rentals, '2026-12-23', '2026-12-24', today, 1), 0, 'the new rental needs its own preparation day 22');
  assert.equal(heldAvailableQuantity(2, rentals, '2026-12-24', '2026-12-25', today, 1), 2, 'both preparation days fit');
  assert.equal(bufferDaysOf({ bufferDays: 3 }), 3);
  assert.equal(bufferDaysOf({ bufferDays: -1 }), 0);
  assert.equal(bufferDaysOf({ bufferDays: 31 }), 0);
  assert.equal(bufferDaysOf(null), 0);
});

test('D28-2: availability periods keep the buffer, validate it and drop invalid values', () => {
  assert.deepEqual(readPeriods({ from: null, to: null, blocked: [], bufferDays: 2 }), { from: null, to: null, blocked: [], bufferDays: 2 });
  assert.equal(readPeriods({ bufferDays: 0 }), null);
  assert.deepEqual(periodsErrors({ from: null, to: null, blocked: [], bufferDays: 1.5 }), ['Preparation days must be a whole number from 0 to 30.']);
  assert.deepEqual(cleanPeriods({ from: null, to: null, blocked: [], bufferDays: 3 }), { from: null, to: null, blocked: [], bufferDays: 3 });
});
