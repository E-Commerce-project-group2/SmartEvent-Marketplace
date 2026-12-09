import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingEventLink, filterBookingsByEvent } from '../src/app/core/services/booking-event-links.ts';

test('keeps a selected event ID as text and leaves an unlinked booking unlinked', () => {
  assert.deepEqual(bookingEventLink('event-42'), { eventId: 'event-42' });
  assert.deepEqual(bookingEventLink(null), {});
});

test('returns only bookings for the exact event ID', () => {
  const bookings = [
    { id: 'same', eventId: 'event-42' },
    { id: 'substring', eventId: 'event-420' },
    { id: 'unlinked', eventId: null },
  ];

  assert.deepEqual(filterBookingsByEvent(bookings, 'event-42'), [{ id: 'same', eventId: 'event-42' }]);
  assert.deepEqual(filterBookingsByEvent(bookings, ''), []);
});
