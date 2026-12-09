import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookingRecord } from '../models/booking.model';
import type { ServiceRecord } from '../models/service.model';
import { checkBookingAvailability } from './booking-availability-rules';

const service: ServiceRecord = {
  id: 'venue-1', companyId: 'company-1', categoryId: 'venue', serviceType: 'venue', name: 'Hall', description: '',
  images: [], pricing: { model: 'per_hour', amount: 100, currency: 'JOD' }, packages: [], coverage: { cities: ['Amman'] },
  availability: { leadTimeDays: 2, blockedDates: ['2027-04-12'], openingHours: { from: '08:00', to: '22:00' } },
  venue: { capacity: { min: 20, max: 100 }, amenities: [], address: 'Amman', city: 'Amman', rules: [] },
  catering: null, bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published', createdAt: '',
};

const candidate = { date: '2027-04-10', startTime: '10:00', endTime: '12:00', guests: 50 };
const existing = (overrides: Partial<BookingRecord> = {}): BookingRecord => ({
  id: 'booking-1', bookingNumber: 'BKG-1', customerId: 'customer-1', companyId: 'company-1', serviceId: 'venue-1',
  serviceType: 'venue', serviceSnapshot: { name: 'Hall' }, eventType: 'Wedding',
  schedule: { date: '2027-04-10', startTime: '11:00', endTime: '13:00' }, guests: 50,
  package: { id: '', name: 'No package' }, menuSelection: [], location: { address: 'Amman', city: 'Amman' }, notes: '',
  pricing: { base: 100, extras: [], total: 100, currency: 'JOD' }, status: 'pending', statusHistory: [], paymentId: null, createdAt: '',
  ...overrides,
});

test('allows a valid booking when the venue has no conflicting reservation', () => {
  assert.equal(checkBookingAvailability(service, candidate, [], '2027-04-01').available, true);
});

test('rejects a booking that overlaps an active reservation for the same service', () => {
  const result = checkBookingAvailability(service, candidate, [existing()], '2027-04-01');
  assert.equal(result.available, false);
  assert.equal(result.reason, 'This service already has a booking during that time. Choose another time.');
});

test('does not treat cancelled, rejected, or completed bookings as reservations', () => {
  for (const status of ['cancelled', 'rejected', 'completed']) {
    assert.equal(checkBookingAvailability(service, candidate, [existing({ status })], '2027-04-01').available, true);
  }
});

test('ignores the pending booking currently being reviewed by the provider', () => {
  const reviewedBooking = existing();
  const result = checkBookingAvailability(service, candidate, [reviewedBooking], '2027-04-01', reviewedBooking.id);
  assert.equal(result.available, true);
});

test('allows adjacent bookings when their time ranges do not overlap', () => {
  const result = checkBookingAvailability(service, candidate, [existing({ schedule: { date: candidate.date, startTime: '08:00', endTime: '10:00' } })], '2027-04-01');
  assert.equal(result.available, true);
});

test('rejects a guest count beyond the service capacity', () => {
  const result = checkBookingAvailability(service, { ...candidate, guests: 101 }, [], '2027-04-01');
  assert.equal(result.available, false);
  assert.match(result.reason, /capacity/);
});

test('rejects blocked dates, insufficient lead time, and hours outside provider availability', () => {
  assert.equal(checkBookingAvailability(service, { ...candidate, date: '2027-04-12' }, [], '2027-04-01').available, false);
  assert.equal(checkBookingAvailability(service, { ...candidate, date: '2027-04-02' }, [], '2027-04-01').available, false);
  assert.equal(checkBookingAvailability(service, { ...candidate, startTime: '07:00' }, [], '2027-04-01').available, false);
});
