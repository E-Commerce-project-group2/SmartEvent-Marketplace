import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookingRecord } from '../models/booking.model';
import { providerFinance } from './provider-finance';

const b = (status: string, total: number, date: string, exec?: string) =>
  ({ id: date + status, status, pricing: { total, base: total, extras: [], currency: 'JOD' }, schedule: { date }, createdAt: date, execution: exec ? { status: exec } : null }) as unknown as BookingRecord;

test('PF-1: booked values per month; pending, cancelled and rejected are kept apart', () => {
  const f = providerFinance([b('confirmed', 100, '2026-12-01'), b('confirmed', 50.5, '2026-12-20', 'completed'), b('completed', 20, '2026-11-02'), b('pending', 70, '2026-12-05'), b('cancelled', 999, '2026-12-06'), b('rejected', 1, '2026-12-07')]);
  assert.equal(f.confirmedValue, 100);
  assert.equal(f.completedValue, 70.5);
  assert.equal(f.pendingValue, 70);
  assert.equal(f.cancelledCount, 1);
  assert.equal(f.rejectedCount, 1);
  assert.deepEqual(f.months.map((m) => m.month), ['2026-12', '2026-11']);
  assert.deepEqual(f.months[0], { month: '2026-12', confirmed: 100, completed: 50.5, count: 2 });
});
