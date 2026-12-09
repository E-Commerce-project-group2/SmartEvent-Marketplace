// Decision 23 (revised): a pending rental request holds stock for PENDING_HOLD_DAYS after it was sent, and never past its start day.
// Checked through the shared rule and through every consumer that reads it: checkout (availableQuantity), the AI and the calendar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PENDING_HOLD_DAYS, heldAvailableQuantity, holdWindow, pendingHoldExpired, rentableUnits } from './equipment-calendar';
import type { CalendarRental } from './equipment-calendar';
import { availableUnits } from '../ai/utils/maths';

const req = (over: Partial<CalendarRental> = {}): CalendarRental => ({
  id: 'r1', quantity: 3, status: 'pending', period: { startDate: '2027-03-10', endDate: '2027-03-13' }, createdAt: '2027-03-01T09:00:00Z', ...over,
});

test('D23-1: a pending request holds for PENDING_HOLD_DAYS, then frees its units', () => {
  assert.equal(PENDING_HOLD_DAYS, 2);
  assert.equal(pendingHoldExpired(req(), '2027-03-01'), false); // sent today
  assert.equal(pendingHoldExpired(req(), '2027-03-02'), false); // last held day
  assert.equal(pendingHoldExpired(req(), '2027-03-03'), true); //  2 days after: released
  assert.equal(heldAvailableQuantity(4, [req()], '2027-03-10', '2027-03-13', '2027-03-02'), 1);
  assert.equal(heldAvailableQuantity(4, [req()], '2027-03-10', '2027-03-13', '2027-03-03'), 4);
});

test('D23-2: a pending request never holds once its start day arrives, even if just sent', () => {
  const late = req({ createdAt: '2027-03-09T20:00:00Z' });
  assert.equal(pendingHoldExpired(late, '2027-03-09'), false);
  assert.equal(pendingHoldExpired(late, '2027-03-10'), true);
  assert.equal(holdWindow(late, '2027-03-10'), null);
});

test('D23-3: accepted, delivered and overdue rentals never expire; a pending request without a send time holds until its start day', () => {
  for (const status of ['approved', 'delivered', 'overdue']) assert.notEqual(holdWindow(req({ status }), '2027-03-09'), null, status);
  const legacy = req({ createdAt: undefined });
  assert.notEqual(holdWindow(legacy, '2027-03-09'), null);
  assert.equal(holdWindow(legacy, '2027-03-10'), null);
});

test('D23-4: checkout rule and the AI agree on expired holds (same day, same records)', () => {
  const rentals = [req(), req({ id: 'r2', quantity: 1, status: 'approved', createdAt: '2027-02-01T00:00:00Z' })];
  for (const today of ['2027-03-02', '2027-03-03']) {
    const rule = rentableUnits(5, null, rentals, '2027-03-10', '2027-03-13', today);
    const ai = availableUnits({ id: 'p1', rentQuantity: 5, condition: 'good' } as never,
      rentals.map((r) => ({ productId: 'p1', id: r.id, quantity: r.quantity, start: r.period.startDate, end: r.period.endDate, status: r.status, createdAt: r.createdAt })),
      '2027-03-10', '2027-03-13', today);
    assert.equal(ai, rule, today);
  }
  assert.equal(rentableUnits(5, null, rentals, '2027-03-10', '2027-03-13', '2027-03-02'), 1);
  assert.equal(rentableUnits(5, null, rentals, '2027-03-10', '2027-03-13', '2027-03-03'), 4);
});
