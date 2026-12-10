import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasBlockingBooking } from './venue-date-availability';

const booking = (serviceId: string, date: string, status: string) => ({
  serviceId,
  schedule: { date, startTime: '09:00', endTime: '10:00' },
  status,
});

test('blocks a venue date for pending or confirmed bookings for that venue', () => {
  const bookings = [booking('venue-1', '2026-12-20', 'pending'), booking('venue-1', '2026-12-21', 'confirmed')];
  assert.equal(hasBlockingBooking('venue-1', '2026-12-20', bookings), true);
  assert.equal(hasBlockingBooking('venue-1', '2026-12-21', bookings), true);
});

test('allows a date when bookings are for another service, another date, or a non-active status', () => {
  const bookings = [
    booking('venue-2', '2026-12-20', 'confirmed'),
    booking('venue-1', '2026-12-21', 'pending'),
    booking('venue-1', '2026-12-20', 'cancelled'),
  ];
  assert.equal(hasBlockingBooking('venue-1', '2026-12-20', bookings), false);
});
