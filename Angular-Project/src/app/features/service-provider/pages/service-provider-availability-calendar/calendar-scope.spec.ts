import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canUpdateCalendarService, scopeCalendarBookings, scopeCalendarServices } from './calendar-scope';

const service = (id: string, companyId: string, status = 'published') => ({ id, companyId, status });
const booking = (id: string, companyId: string, serviceId: string) => ({ id, companyId, serviceId });

test('calendar services and bookings are limited to this company and its published services', () => {
  const services = [service('s1', 'c1'), service('s2', 'c2'), service('s3', 'c1', 'suspended')];
  const ownServices = scopeCalendarServices(services, 'c1');
  assert.deepEqual(ownServices.map((item) => item.id), ['s1']);
  const bookings = [booking('b1', 'c1', 's1'), booking('b2', 'c2', 's2'), booking('b3', 'c2', 's1'), booking('b4', 'c1', 's2')];
  assert.deepEqual(scopeCalendarBookings(bookings, 'c1', ownServices).map((item) => item.id), ['b1']);
});

test('calendar date updates require a service owned by the signed-in company', () => {
  assert.equal(canUpdateCalendarService(service('s1', 'c1'), 'c1'), true);
  assert.equal(canUpdateCalendarService(service('s2', 'c2'), 'c1'), false);
  assert.equal(canUpdateCalendarService(service('s1', 'c1'), ''), false);
});
