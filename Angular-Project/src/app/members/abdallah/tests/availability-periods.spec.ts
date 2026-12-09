import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPeriods, describePeriods, MAX_BLOCKED, periodAllowsDate, periodError, periodsErrors, readPeriods } from '../../../core/services/availability-periods';
import { checkRent, rentableOnDate } from '../products/product-rules';
import { rentalColumn } from '../products/compare-rental';
import { chair, day } from './fixtures';

const window = { from: '2026-12-10', to: '2026-12-31', blocked: [{ from: '2026-12-20', to: '2026-12-22', reason: 'Wedding at our own hall' }] };

test('PROD-01: no periods means no limit', () => {
  assert.equal(periodError(null, '2026-12-10', '2026-12-12'), '');
  assert.equal(periodError(undefined, '2026-12-10', '2026-12-12'), '');
  assert.deepEqual(describePeriods(null), []);
  assert.equal(readPeriods({}), null);
  assert.equal(readPeriods('nonsense'), null);
});

test('PROD-01: the rental must sit inside the window, and the return may be on the last day', () => {
  assert.match(periodError(window, '2026-12-09', '2026-12-11'), /from 2026-12-10/);
  assert.match(periodError(window, '2026-12-30', '2027-01-02'), /until 2026-12-31/);
  assert.equal(periodError(window, '2026-12-28', '2026-12-31'), '');
});

test('PROD-01: a blocked period cannot overlap the rental nights, but back-to-back is allowed', () => {
  assert.match(periodError(window, '2026-12-19', '2026-12-21'), /2026-12-20 to 2026-12-22 \(Wedding/);
  assert.match(periodError(window, '2026-12-21', '2026-12-25'), /Not available/);
  assert.equal(periodError(window, '2026-12-18', '2026-12-20'), '', 'returned on the first blocked day');
  assert.equal(periodError(window, '2026-12-23', '2026-12-26'), '', 'starts after the block');
});

test('PROD-01: the form rules', () => {
  assert.deepEqual(periodsErrors(null), []);
  assert.deepEqual(periodsErrors({ from: '2026-12-01', to: '2026-12-31', blocked: [] }), []);
  assert.match(periodsErrors({ from: '2026-12-31', to: '2026-12-01', blocked: [] })[0], /last day must not be before/);
  assert.match(periodsErrors({ from: null, to: null, blocked: [{ from: '', to: '2026-12-01', reason: '' }] })[0], /enter both dates/);
  assert.match(periodsErrors({ from: null, to: null, blocked: [{ from: '2026-12-05', to: '2026-12-01', reason: '' }] })[0], /end must not be before/);
  assert.match(periodsErrors({ from: null, to: null, blocked: Array.from({ length: MAX_BLOCKED + 1 }, () => ({ from: '2026-12-01', to: '2026-12-02', reason: '' })) })[0], /at most 10/);
  assert.match(periodsErrors({ from: null, to: null, blocked: [{ from: '2026-12-01', to: '2026-12-02', reason: 'x'.repeat(81) }] })[0], /within 80/);
});

test('PROD-01: saving cleans the periods', () => {
  assert.equal(cleanPeriods({ from: '', to: '', blocked: [] } as never), null);
  const cleaned = cleanPeriods({ from: '2026-12-01', to: null, blocked: [{ from: '2026-12-20', to: '2026-12-21', reason: ' b ' }, { from: '2026-12-05', to: '2026-12-06', reason: '' }] });
  assert.deepEqual(cleaned?.blocked.map((b) => b.from), ['2026-12-05', '2026-12-20']);
  assert.equal(cleaned?.blocked[1].reason, 'b');
  assert.deepEqual(describePeriods(window), ['Available to rent from 2026-12-10 until 2026-12-31.', 'Not available 2026-12-20 to 2026-12-22 (Wedding at our own hall).']);
});

test('PROD-01: checkRent, the date filter and Compare all use the same periods', () => {
  const blocked = { from: day(3), to: day(30), blocked: [{ from: day(10), to: day(12), reason: '' }] };
  const product = chair({ availability: blocked });
  const bad = checkRent(product, { startDate: day(9), endDate: day(11), quantity: 1 }, [], []);
  assert.match(bad.error, /Not available/);
  assert.equal(checkRent(product, { startDate: day(3), endDate: day(4), quantity: 1 }, [], []).error, '');
  assert.equal(rentableOnDate(product, day(10), []), false);
  assert.equal(rentableOnDate(product, day(4), []), true);
  assert.equal(rentableOnDate(chair(), day(10), []), true);
  assert.match(rentalColumn(product, { startDate: day(9), endDate: day(11), quantity: 1 }, 5).error, /Not available/);
  assert.equal(periodAllowsDate(blocked, day(4)), true);
});
