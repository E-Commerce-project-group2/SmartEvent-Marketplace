import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthService } from '../auth/auth.service';
import { AiAuditService } from '../ai/services/ai-audit.service';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };

const make = (admin: boolean) => Injector.create({ providers: [{ provide: AiAuditService, useClass: AiAuditService, deps: [] }, { provide: AuthService, useValue: { hasRole: (r: string[]) => admin && r.includes('admin') } }] }).get(AiAuditService);

test('records hold only role, tool, result, reason and duration; admin reads them newest first', () => {
  store.clear();
  const audit = make(true);
  audit.record({ role: 'customer', tool: 'add_to_cart', result: 'allowed', reason: 'ok', durationMs: 12.4 });
  audit.record({ role: 'customer', tool: 'add_to_cart', result: 'cancelled', reason: 'not-confirmed' });
  const view = audit.listForAdmin();
  assert.equal(view.scope, 'this-browser');
  assert.equal(view.tamperProof, false);
  assert.equal(view.records[0].result, 'cancelled');
  assert.deepEqual(Object.keys(view.records[1]).sort(), ['actorRole', 'at', 'capability', 'durationMs', 'id', 'model', 'reason', 'requestId', 'result', 'tool']);
  assert.equal(view.records[1].durationMs, 12);
});

test('a non-admin cannot read the records, and a failing sink never breaks recording', () => {
  const user = make(false);
  assert.throws(() => user.listForAdmin());
  const admin = make(true);
  admin.sink = { append: () => { throw new Error('down'); } };
  assert.doesNotThrow(() => admin.record({ role: 'admin', tool: 'x', result: 'denied', reason: 'unavailable' }));
});

test('the ring keeps the last 200 records', () => {
  store.clear();
  const audit = make(true);
  for (let i = 0; i < 230; i++) audit.record({ role: 'customer', tool: `t${i}`, result: 'allowed', reason: 'ok' });
  const rows = audit.listForAdmin().records;
  assert.equal(rows.length, 200);
  assert.equal(rows[0].tool, 't229');
});
