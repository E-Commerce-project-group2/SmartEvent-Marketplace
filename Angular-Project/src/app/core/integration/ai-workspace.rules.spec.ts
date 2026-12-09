import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventModel } from '../../features/customer/events/models/event.model';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';
import { compareQuotes, eventSuggestions, newEventProblem, requirementProblem } from './ai-workspace.rules';

const ev = (o: Partial<EventModel> = {}): EventModel => ({
  id: 'e1', userId: 'u1', name: 'Wedding', type: 'Wedding', date: '2026-12-20', startTime: '', endTime: '', attendees: 100,
  venue: { mode: 'own', bookingId: null, address: '' }, description: '', budget: { total: 0, currency: 'JOD', allocations: [] },
  requirements: [
    { id: 'r1', label: 'Chairs', category: 'Chairs', quantity: 100, status: 'open', linked: null, notes: '' },
    { id: 'r2', label: 'Tables', category: 'Tables', quantity: 10, status: 'done', notes: '' },
    { id: 'r3', label: 'Stage', category: 'Stage', quantity: 1, status: 'open', linked: { type: 'rental', refId: 'x' }, notes: '' },
  ],
  schedule: [], tasks: [{ id: 't', title: 'Invite', assigneeUserId: 'u1', dueDate: '', status: 'open' }], team: [], status: 'planning', createdAt: '', ...o,
} as EventModel);

test('suggestions: only own upcoming events, only open unlinked requirements, nearest first', () => {
  const s = eventSuggestions([ev(), ev({ id: 'e2', date: '2026-12-11' }), ev({ id: 'x', userId: 'u2' }), ev({ id: 'old', date: '2026-01-01' }), ev({ id: 'done', status: 'completed' })], 'u1', '2026-12-09');
  assert.deepEqual(s.map((x) => x.eventId), ['e2', 'e1']);
  assert.deepEqual(s[0].open.map((r) => r.requirementId), ['r1']);
  assert.equal(s[0].tasksOpen, 1);
});

test('suggestions: an event with everything done is not suggested again', () => {
  const finished = ev({ requirements: [{ id: 'r', label: 'a', category: 'a', quantity: 1, status: 'done', notes: '' }], tasks: [] });
  assert.deepEqual(eventSuggestions([finished], 'u1', '2026-12-09'), []);
});

test('quotations: cheapest usable first, expired and superseded are marked', () => {
  const req = { id: 'q', acceptedQuoteId: null, quotes: [
    { id: 'a1', companyId: 'A', version: 1, currency: 'JOD', items: [{ subtotal: 50 }], validUntil: '2099-01-01' },
    { id: 'a2', companyId: 'A', version: 2, currency: 'JOD', items: [{ subtotal: 80 }], validUntil: '2099-01-01' },
    { id: 'b1', companyId: 'B', version: 1, currency: 'JOD', items: [{ subtotal: 30 }], validUntil: '2000-01-01' },
  ] } as unknown as QuoteRequest;
  const rows = compareQuotes(req, Date.parse('2026-12-09'));
  const byId = Object.fromEntries(rows.map((r) => [r.quoteId, r]));
  assert.equal(byId['a1'].note, 'replaced by a newer version');
  assert.equal(byId['b1'].note, 'expired');
  assert.equal(byId['a2'].usable, true);
  assert.equal(byId['a2'].totalJod, 80);
});

test('event and requirement validation', () => {
  assert.equal(newEventProblem({ name: 'X', type: 'Wedding', date: '2027-01-01', attendees: 10, budget: 100 }, '2026-12-09'), '');
  assert.match(newEventProblem({ name: 'X', type: 'Party', date: '2027-01-01', attendees: 10, budget: 0 }, '2026-12-09'), /type/);
  assert.match(newEventProblem({ name: 'X', type: 'Wedding', date: '2020-01-01', attendees: 10, budget: 0 }, '2026-12-09'), /date/);
  assert.match(newEventProblem({ name: 'X', type: 'Wedding', date: '2027-01-01', attendees: 0, budget: 0 }, '2026-12-09'), /Attendees/);
  assert.match(requirementProblem({ label: 'Chairs', category: '', quantity: 1.5 }), /quantity/);
});
