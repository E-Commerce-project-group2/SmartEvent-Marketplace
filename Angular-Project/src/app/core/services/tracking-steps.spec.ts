import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingTrackingSteps, shipmentTrackingSteps } from './tracking-steps';
import type { BookingRecord } from '../models/booking.model';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';

const booking = (over: Partial<BookingRecord> = {}): BookingRecord => ({
  id: '1', bookingNumber: 'BKG-1', customerId: 'c1', companyId: 'co1', serviceId: 's1', serviceType: 'service',
  serviceSnapshot: { name: 'Test service' },
  eventId: '1', eventType: 'Conference', schedule: { date: '2027-01-01', startTime: '10:00', endTime: '11:00' },
  guests: 10, package: { id: '', name: 'No package' }, menuSelection: [], location: { address: '', city: '' }, notes: '',
  pricing: { base: 0, extras: [], total: 0, currency: 'JOD' }, status: 'pending',
  statusHistory: [{ status: 'pending', at: '2026-12-01T00:00:00Z', byUserId: 'u1', note: '' }],
  paymentId: null, createdAt: '2026-12-01T00:00:00Z', ...over,
});

const shipment = (over: Partial<DeliveryShipment> = {}): DeliveryShipment => ({
  id: '1', recordType: 'shipment', shipmentNumber: 'SH-1-D', legType: 'delivery', supplierCompanyId: '1',
  deliveryProviderCompanyId: '11', status: 'pending', pickup: { name: '', phone: '', address: '', city: '' },
  dropoff: { name: '', phone: '', address: '', city: '' }, deliveryFee: null, feePayer: null, currency: 'JOD',
  trackingHistory: [{ status: 'pending', at: '2026-12-10T15:00:00Z', note: 'Shipment requested.', location: null }],
  createdAt: '2026-12-10T15:00:00Z', ...over,
} as DeliveryShipment);

test('bookingTrackingSteps: the submitted step carries the real timestamp; later steps have none until they happen', () => {
  const steps = bookingTrackingSteps(booking());
  assert.equal(steps[0].state, 'done');
  assert.equal(steps[0].at, '2026-12-01T00:00:00Z');
  assert.equal(steps[1].state, 'current');
  assert.equal(steps[1].at, undefined);
  assert.equal(steps.at(-1)!.state, 'upcoming');
});

test('bookingTrackingSteps: a rejected booking is a short 3-step branch ending in Rejected, with its own timestamp and note', () => {
  const steps = bookingTrackingSteps(booking({
    status: 'rejected',
    statusHistory: [
      { status: 'pending', at: '2026-12-01T00:00:00Z', byUserId: 'u1', note: '' },
      { status: 'rejected', at: '2026-12-02T00:00:00Z', byUserId: 'u2', note: 'Fully booked that day.' },
    ],
  }));
  assert.equal(steps.length, 3);
  assert.equal(steps[2].label, 'Rejected');
  assert.equal(steps[2].at, '2026-12-02T00:00:00Z');
  assert.equal(steps[2].note, 'Fully booked that day.');
});

test('shipmentTrackingSteps: every passed stage is done, the current one is current, later ones are upcoming - with real timestamps and notes', () => {
  const steps = shipmentTrackingSteps(shipment({
    status: 'in_transit',
    trackingHistory: [
      { status: 'pending', at: '2026-12-10T15:00:00Z', note: 'Shipment requested.', location: null },
      { status: 'assigned', at: '2026-12-10T15:05:00Z', note: 'Driver assigned.', location: null },
      { status: 'picked_up', at: '2026-12-10T15:10:00Z', note: 'Collected.', location: { city: 'Sahab' } },
      { status: 'in_transit', at: '2026-12-10T21:00:00Z', note: '', location: null },
    ],
  }));
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'done', 'current', 'upcoming']);
  assert.equal(steps[2].note, 'Collected. (Sahab)');
  assert.equal(steps[3].at, '2026-12-10T21:00:00Z');
  assert.equal(steps[4].at, undefined);
});

test('shipmentTrackingSteps: delivered marks every stage done, none left current', () => {
  const steps = shipmentTrackingSteps(shipment({ status: 'delivered' }));
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'done', 'done', 'done']);
});

test('shipmentTrackingSteps: a failed shipment keeps the stages already passed as done and shows the exception as the current step', () => {
  const steps = shipmentTrackingSteps(shipment({
    status: 'failed',
    trackingHistory: [
      { status: 'pending', at: '2026-12-10T15:00:00Z', note: 'Shipment requested.', location: null },
      { status: 'assigned', at: '2026-12-10T15:05:00Z', note: 'Driver assigned.', location: null },
      { status: 'failed', at: '2026-12-10T16:00:00Z', note: 'Customer unreachable.', location: null },
    ],
  }));
  assert.equal(steps.at(-1)!.label, 'Failed');
  assert.equal(steps.at(-1)!.state, 'current');
  assert.equal(steps.at(-1)!.note, 'Customer unreachable.');
  assert.ok(steps.slice(0, -1).every((s) => s.state === 'done'));
});
