import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookingRecord } from '../models/booking.model';
import { hasSameDuration, prepareRescheduleDecision, prepareRescheduleRequest } from './booking-reschedule-rules';

const booking: BookingRecord = {
  id: 'booking-1', bookingNumber: 'BKG-1', customerId: 'customer-1', companyId: 'company-1', serviceId: 'service-1',
  serviceType: 'service', serviceSnapshot: { name: 'Planner' }, eventType: 'Conference',
  schedule: { date: '2027-04-10', startTime: '10:00', endTime: '12:00' }, guests: 50,
  package: { id: '', name: 'No package' }, menuSelection: [], location: { address: 'Amman', city: 'Amman' }, notes: '',
  pricing: { base: 100, extras: [], total: 100, currency: 'JOD' }, status: 'confirmed', statusHistory: [], paymentId: null, createdAt: '',
};
const proposedSchedule = { date: '2027-04-11', startTime: '10:00', endTime: '12:00' };

test('recognizes a date/time shift with unchanged duration', () => {
  assert.equal(hasSameDuration(booking.schedule, proposedSchedule), true);
  assert.equal(hasSameDuration(booking.schedule, { ...proposedSchedule, endTime: '13:00' }), false);
});

test('records a reschedule request without changing the confirmed schedule', () => {
  const patch = prepareRescheduleRequest(booking, 'customer-1', proposedSchedule, 'change-1', '2027-04-01T10:00:00Z');
  assert.deepEqual(patch?.rescheduleRequest?.proposedSchedule, proposedSchedule);
  assert.deepEqual(booking.schedule, { date: '2027-04-10', startTime: '10:00', endTime: '12:00' });
});

test('only the booking customer can request a change to a confirmed booking and only one can be pending', () => {
  assert.equal(prepareRescheduleRequest(booking, 'other-customer', proposedSchedule, 'change-1', ''), null);
  assert.equal(prepareRescheduleRequest({ ...booking, status: 'pending' }, 'customer-1', proposedSchedule, 'change-1', ''), null);
  assert.equal(prepareRescheduleRequest({ ...booking, rescheduleRequest: { id: 'old', proposedSchedule, requestedAt: '', requestedByUserId: 'customer-1', status: 'pending' } }, 'customer-1', proposedSchedule, 'change-1', ''), null);
});

test('provider rejection retains the original schedule and closes the request history', () => {
  const pending = { ...booking, rescheduleRequest: { id: 'change-1', proposedSchedule, requestedAt: '', requestedByUserId: 'customer-1', status: 'pending' as const }, rescheduleHistory: [{ id: 'change-1', proposedSchedule, requestedAt: '', requestedByUserId: 'customer-1', status: 'pending' as const }] };
  const patch = prepareRescheduleDecision(pending, 'company-1', false, 'provider-1', '2027-04-01T12:00:00Z', 'Unavailable');
  assert.equal(patch?.schedule, undefined);
  assert.equal(patch?.rescheduleRequest?.status, 'rejected');
  assert.equal(patch?.rescheduleHistory?.[0].note, 'Unavailable');
});

test('provider acceptance applies the proposed schedule only after accepting it', () => {
  const pending = { ...booking, rescheduleRequest: { id: 'change-1', proposedSchedule, requestedAt: '', requestedByUserId: 'customer-1', status: 'pending' as const } };
  const patch = prepareRescheduleDecision(pending, 'company-1', true, 'provider-1', '2027-04-01T12:00:00Z');
  assert.deepEqual(patch?.schedule, proposedSchedule);
  assert.equal(patch?.rescheduleRequest?.status, 'accepted');
  assert.equal(prepareRescheduleDecision(pending, 'other-company', true, 'provider-1', ''), null);
});
