import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookingRecord } from '../models/booking.model';
import type { ServiceRecord } from '../models/service.model';
import { alreadyRequested, serviceEstimate, serviceLineProblem, toBookingRequest, toServiceLine } from './service-cart';
import type { ServiceLineInput } from './service-cart';

const svc = (o: Partial<ServiceRecord> = {}): ServiceRecord => ({
  id: 's1', companyId: 'c1', categoryId: '3', serviceType: 'service', name: 'DJ', description: '', images: [],
  pricing: { model: 'per_hour', amount: 50, currency: 'JOD' }, packages: [{ id: 'p1', name: 'Gold', price: 300, includes: [] }],
  coverage: { cities: ['Amman'] }, availability: { leadTimeDays: 0, blockedDates: [] }, bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published', createdAt: '', ...o,
} as ServiceRecord);
const input = (o: Partial<ServiceLineInput> = {}): ServiceLineInput => ({
  serviceId: 's1', packageId: null, menuItemIds: [], eventType: 'Wedding', schedule: { date: '2027-05-01', startTime: '18:00', endTime: '22:00' },
  guests: 50, location: { address: 'Street 1', city: 'Amman' }, notes: '', eventId: null, ...o,
});
const today = '2026-12-09';

test('estimate follows the service price model and packages', () => {
  assert.equal(serviceEstimate(svc(), input()), 200, '4 hours x 50');
  assert.equal(serviceEstimate(svc(), input({ packageId: 'p1' })), 300);
  assert.equal(serviceEstimate(svc({ pricing: { model: 'per_person', amount: 10, currency: 'JOD' } }), input()), 500);
  assert.equal(serviceEstimate(svc({ pricing: { model: 'per_person', amount: 10, currency: 'JOD' } }), input({ packageId: 'p1' })), 15000);
});

test('valid line passes; unpublished service, unapproved company, past date, bad times and guests are refused', () => {
  assert.equal(serviceLineProblem(input(), svc(), 'approved', today), '');
  assert.match(serviceLineProblem(input(), svc({ status: 'suspended' }), 'approved', today), /not available/);
  assert.match(serviceLineProblem(input(), null, 'approved', today), /not available/);
  assert.match(serviceLineProblem(input(), svc(), 'pending', today), /not approved/);
  assert.match(serviceLineProblem(input({ schedule: { date: '2026-01-01', startTime: '18:00', endTime: '22:00' } }), svc(), 'approved', today), /date/);
  assert.match(serviceLineProblem(input({ schedule: { date: '2027-05-01', startTime: '22:00', endTime: '18:00' } }), svc(), 'approved', today), /end time/);
  assert.match(serviceLineProblem(input({ guests: 0 }), svc(), 'approved', today), /guest/);
  assert.match(serviceLineProblem(input({ guests: 500 }), svc({ venue: { capacity: { min: 10, max: 200 }, amenities: [], address: '', city: '', rules: [] } }), 'approved', today), /10 to 200/);
  assert.match(serviceLineProblem(input({ packageId: 'gone' }), svc(), 'approved', today), /package/);
  assert.match(serviceLineProblem(input({ menuItemIds: ['m9'] }), svc(), 'approved', today), /menu/);
});

test('the booking request uses current service data, pending status and no payment', () => {
  const line = toServiceLine(input({ packageId: 'p1', eventId: 'e1' }), svc(), 'L1', 'now');
  assert.equal(line.estimatedTotalAtAdd, 300);
  const body = toBookingRequest(line, svc({ packages: [{ id: 'p1', name: 'Gold', price: 320, includes: [] }] }), 'u1');
  assert.equal(body.status, 'pending');
  assert.equal(body.paymentId, null);
  assert.equal(body.pricing.total, 320, 'the current price, not the stored estimate');
  assert.equal(body.eventId, 'e1');
  assert.deepEqual(body.package, { id: 'p1', name: 'Gold' });
});

test('a request sent with an equipment checkout carries the same checkoutId; a standalone one carries none', () => {
  const line = toServiceLine(input(), svc(), 'L1', 'now');
  assert.equal(toBookingRequest(line, svc(), 'u1', 'chk-1').checkoutId, 'chk-1');
  assert.equal('checkoutId' in toBookingRequest(line, svc(), 'u1'), false);
});

test('a request that already exists is not sent twice; cancelled ones do not count', () => {
  const line = toServiceLine(input(), svc(), 'L1', 'now');
  const b = (status: string) => ({ customerId: 'u1', serviceId: 's1', status, schedule: { ...line.schedule } }) as BookingRecord;
  assert.equal(alreadyRequested(line, 'u1', [b('pending')]), true);
  assert.equal(alreadyRequested(line, 'u1', [b('cancelled')]), false);
  assert.equal(alreadyRequested(line, 'u2', [b('pending')]), false);
});
