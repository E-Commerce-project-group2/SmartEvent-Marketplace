import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_ACCESS_ENTRIES, accessReview, appendAccess, readAccessLog } from './access-log';

test('AD10-1: entries are validated, sorted and capped; nothing but time, method, outcome and reason is kept', () => {
  const raw = [
    { at: '2026-12-02T10:00:00Z', method: 'password', outcome: 'success', reason: '', ip: '1.2.3.4' },
    { at: '2026-12-01T10:00:00Z', method: 'provider', outcome: 'refused', reason: 'auth/suspended' },
    { at: 'yesterday', method: 'password', outcome: 'success' },
    { at: '2026-12-03T10:00:00Z', method: 'face', outcome: 'success' },
    null,
  ];
  const log = readAccessLog(raw);
  assert.deepEqual(log.map((e) => e.at), ['2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z']);
  assert.equal('ip' in log[1], false);
  assert.deepEqual(readAccessLog('nope'), []);
  let many: unknown = [];
  for (let i = 0; i < MAX_ACCESS_ENTRIES + 5; i++) many = appendAccess(many, { at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), method: 'password', outcome: 'success', reason: '' });
  assert.equal((many as unknown[]).length, MAX_ACCESS_ENTRIES);
  assert.equal((many as { at: string }[])[0].at, new Date(Date.UTC(2026, 11, 1, 0, 5)).toISOString(), 'oldest dropped');
});

test('AD10-2: the review puts accounts with refused sign-ins first and falls back to lastLoginAt for older accounts', () => {
  const rows = accessReview([
    { id: '1', name: 'Old', lastLoginAt: '2026-11-01T00:00:00Z' },
    { id: '2', name: 'Busy', accessLog: [{ at: '2026-12-05T00:00:00Z', method: 'password', outcome: 'success' }] },
    { id: '3', name: 'Suspended', status: 'suspended', accessLog: [{ at: '2026-12-01T00:00:00Z', method: 'password', outcome: 'success' }, { at: '2026-12-04T00:00:00Z', method: 'password', outcome: 'refused', reason: 'auth/suspended' }] },
  ]);
  assert.deepEqual(rows.map((r) => r.id), ['3', '2', '1']);
  assert.deepEqual([rows[0].refusedCount, rows[0].successCount, rows[0].entries[0].reason], [1, 1, 'auth/suspended']);
  assert.equal(rows[2].lastSuccess, '2026-11-01T00:00:00Z');
});
