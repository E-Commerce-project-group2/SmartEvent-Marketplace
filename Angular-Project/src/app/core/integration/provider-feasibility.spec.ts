import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feasibilityRequestOf, feasible, providerFeasibility } from './provider-feasibility';

const booking = { schedule: { date: '2026-12-20', startTime: '18:00', endTime: '22:00' }, guests: 150, location: { city: 'Amman', address: 'Secret street 4' }, eventType: 'wedding', customerId: 'c1', notes: 'private', pricing: { total: 900 } };
const service = { coverage: { cities: ['Amman', 'Zarqa'] }, availability: { leadTimeDays: 7, blockedDates: ['2026-12-25'], openingHours: { from: '08:00', to: '23:00' } }, catering: { minGuests: 50, maxGuests: 300 } };

test('SP33-1: the provider view receives only the needed fields', () => {
  const r = feasibilityRequestOf(booking);
  assert.deepEqual(Object.keys(r).sort(), ['city', 'date', 'endTime', 'eventType', 'guests', 'startTime']);
  assert.doesNotMatch(JSON.stringify(r), /Secret|private|c1|900/);
});

test('SP33-2: each rule is checked and the result is feasible only when every check is ok', () => {
  const ok = providerFeasibility(feasibilityRequestOf(booking), service, '2026-12-09', true);
  assert.equal(feasible(ok), 'feasible');
  const bad = providerFeasibility(feasibilityRequestOf({ ...booking, guests: 400, location: { ...booking.location, city: 'Aqaba' } }), service, '2026-12-17', false);
  assert.deepEqual(bad.filter((c) => c.result === 'problem').map((c) => c.key).sort(), ['calendar', 'capacity', 'coverage', 'lead_time']);
  assert.equal(feasible(bad), 'not_feasible');
});

test('SP33-3: missing settings are unknown (needs review), never reported as feasible', () => {
  const checks = providerFeasibility(feasibilityRequestOf(booking), {}, '2026-12-09', null);
  assert.equal(feasible(checks), 'needs_review');
  assert.ok(checks.filter((c) => c.result === 'unknown').length >= 4);
});
