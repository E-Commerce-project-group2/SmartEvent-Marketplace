import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventModel } from '../../features/customer/events/models/event.model';
import type { EventLinks } from '../../features/customer/events/services/event-links';
import { buildPostEventReport } from './post-event-analytics';

const event = (o: Partial<EventModel> = {}): EventModel => ({
  id: 'e1', userId: 'u', name: 'Party', type: 'Birthday', date: '2026-01-01', startTime: '', endTime: '', attendees: 10,
  venue: { mode: 'own', bookingId: null, address: '' }, description: '', budget: { total: 100, currency: 'JOD', allocations: [{ category: 'Food', planned: 40 }] },
  requirements: [{ id: 'r1', label: 'Chairs', category: 'x', quantity: 1, status: 'done', notes: '' }, { id: 'r2', label: 'Cake', category: 'x', quantity: 1, status: 'open', notes: '' }],
  schedule: [], tasks: [{ id: 't', title: 'a', assigneeUserId: 'u', dueDate: '', status: 'done' }], team: [], status: 'completed', createdAt: '', ...o,
} as EventModel);
const rec = (id: string, spendJod?: number, status = 'completed') => ({ id, name: id, status, ...(spendJod === undefined ? {} : { spendJod }) });
const links = (o: Partial<EventLinks> = {}): EventLinks => ({ orders: [], rentals: [], bookings: [], ...o });

test('not completed: no report numbers', () => {
  const r = buildPostEventReport(event({ status: 'planning' }), links());
  assert.equal(r.ready, false);
  assert.equal(r.spentJod, null);
});

test('completed: exact spend and variance, cancelled records ignored', () => {
  const r = buildPostEventReport(event(), links({ orders: [rec('o1', 30.1), rec('o2', 99, 'cancelled')], bookings: [rec('b1', 20.2)] }));
  assert.equal(r.spentJod, 50.3);
  assert.equal(r.varianceJod, 49.7);
  assert.deepEqual(r.requirements, { total: 2, done: 1, open: 1 });
  assert.equal(r.requirementsDonePct, 50);
});

test('over budget gives a negative variance', () => {
  assert.equal(buildPostEventReport(event(), links({ rentals: [rec('r', 120)] })).varianceJod, -20);
});

test('an unknown amount is never counted as zero', () => {
  const r = buildPostEventReport(event(), links({ orders: [rec('o1', 10), rec('o2')] }));
  assert.equal(r.spentJod, null);
  assert.equal(r.varianceJod, null);
  assert.deepEqual(r.unknownSpendRecords, ['o2']);
});

test('links that failed to load make spend unknown, and no requirements gives no percentage', () => {
  const r = buildPostEventReport(event({ requirements: [] }), null);
  assert.equal(r.spentJod, null);
  assert.equal(r.requirementsDonePct, null);
  assert.match(r.reason, /could not be loaded/);
});
