import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unitHistory } from './unit-history';

const r = (id: string, start: string, codes: string[] | null, productId = 'p1', status = 'returned') => ({ id, productId, status, unitCodes: codes, period: { startDate: start, endDate: start } });

test('history lists only rentals of that unit, oldest first', () => {
  const h = unitHistory('CH-0001', 'p1', [r('b', '2026-03-01', ['CH-0001']), r('a', '2026-01-01', ['CH-0001', 'CH-0002']), r('c', '2026-02-01', ['CH-0002']), r('d', '2026-02-01', ['CH-0001'], 'p2')]);
  assert.deepEqual(h.map((m) => m.rentalId), ['a', 'b']);
});

test('rentals without recorded codes give an empty history, never a guess', () => {
  assert.deepEqual(unitHistory('CH-0001', 'p1', [r('a', '2026-01-01', null), r('b', '2026-01-02', [])]), []);
});
