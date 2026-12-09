import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { eventAttention } from './event-attention';

const NOW = Date.parse('2026-12-09T10:00:00Z');
const ev = (o: Partial<EventModel> = {}): EventModel => ({
  id: 'E1', userId: 'U', name: 'Gala', type: 'Other', date: '2026-12-15', startTime: '18:00', endTime: '22:00', attendees: 100,
  venue: { mode: 'undecided', bookingId: null, address: '' }, description: '', budget: { total: 1000, currency: 'JOD', allocations: [{ category: 'a', planned: 1200 }] },
  requirements: [{ id: 'r', label: 'Chairs', category: 'x', quantity: 1, status: 'open', notes: '' }], schedule: [],
  tasks: [{ id: 't', title: 'Call', assigneeUserId: 'U', dueDate: '2026-12-01', status: 'open' }], team: [], status: 'planning', createdAt: '', ...o,
});

test('ATT-1: an event in 6 days with gaps gets each warning once', () => {
  const codes = eventAttention(ev(), 1500, NOW).map((a) => a.code).sort();
  assert.deepEqual(codes, ['no-schedule', 'no-venue', 'open-requirements', 'over-planned', 'over-spent', 'overdue-tasks'].sort());
});

test('ATT-2: nothing for completed or cancelled events; a passed date gives one note', () => {
  assert.deepEqual(eventAttention(ev({ status: 'completed' }), null, NOW), []);
  assert.deepEqual(eventAttention(ev({ date: '2026-12-01' }), null, NOW).map((a) => a.code), ['date-passed']);
});

test('ATT-3: a far event with a decided venue and a fitting budget is quiet', () => {
  const quiet = ev({ date: '2027-06-01', venue: { mode: 'own', bookingId: null, address: 'Home' }, budget: { total: 2000, currency: 'JOD', allocations: [] }, tasks: [] });
  assert.deepEqual(eventAttention(quiet, 100, NOW), []);
});
