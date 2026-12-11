import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { of } from 'rxjs';
import { EventService } from '../../features/customer/events/services/event.service';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { CartService } from '../services/cart.service';
import { AiWorkspaceService } from './ai-workspace.service';
import { ServiceCartService } from './service-cart.service';

const event = { id: 'e1', userId: 'u1', name: 'Wedding', status: 'planning', requirements: [{ id: 'r1', label: 'Chairs', category: 'Chairs', quantity: 100, status: 'open', notes: '' }], tasks: [] };

function setup(user: { id: string; role: string } | null, statuses: Record<string, string> = { s1: 'approved' }) {
  const writes: string[] = [];
  const injector = Injector.create({ providers: [
    { provide: AiWorkspaceService, useClass: AiWorkspaceService, deps: [] },
    { provide: AuthService, useValue: { user: () => user } },
    { provide: EventService, useValue: {
      getEvent: (id: string) => of(id === 'e1' ? structuredClone(event) : { ...event, id, userId: 'someone-else' }),
      getEvents: () => of([event]),
      createEvent: (b: object) => (writes.push('event'), of({ ...b, id: 'new' })),
      updateEvent: (b: object) => (writes.push('update'), of(b)),
    } },
    { provide: QuoteRequestService, useValue: { list: () => of([]), create: (b: object) => (writes.push('rfq'), of({ ...b, id: 'q1' })) } },
    { provide: CompanyService, useValue: { getStatus: async (id: string) => statuses[id] ?? null } },
    { provide: CartService, useValue: {
      get: async () => ({ items: [{ lineId: 'L1', quantity: 2 }] }),
      setQuantity: async (_u: string, _l: string, q: number) => (writes.push('qty'), { items: [{ lineId: 'L1', quantity: q }] }),
      remove: async () => (writes.push('remove'), { items: [] }),
    } },
    { provide: ServiceCartService, useValue: { add: async () => { writes.push('service'); } } },
    { provide: NotificationService, useValue: { notifyUser: async () => true } },
  ] });
  return { w: injector.get(AiWorkspaceService), writes };
}

test('every write refuses another account, a non-customer or a signed-out user', async () => {
  for (const user of [null, { id: 'u2', role: 'customer' }, { id: 'u1', role: 'company' }]) {
    const { w, writes } = setup(user);
    await assert.rejects(w.createEvent('u1', { name: 'X', type: 'Wedding', date: '2099-01-01', attendees: 5, budget: 0 }));
    await assert.rejects(w.updateCartLine('u1', 'L1', 3));
    await assert.rejects(w.suggestions('u1'));
    assert.deepEqual(writes, []);
  }
});

test('events of someone else are never read or changed', async () => {
  const { w, writes } = setup({ id: 'u1', role: 'customer' });
  await assert.rejects(w.addRequirement('u1', 'e9', { label: 'Tables', category: '', quantity: 2 }), /not found in your account/);
  await assert.rejects(w.compareQuotations('u1', 'e9'), /not found in your account/);
  assert.deepEqual(writes, []);
});

test('add requirement, create event, cart changes: confirmed only from the saved answer', async () => {
  const { w, writes } = setup({ id: 'u1', role: 'customer' });
  assert.equal((await w.addRequirement('u1', 'e1', { label: 'Tables', category: '', quantity: 10 })).confirmed, true);
  assert.equal((await w.createEvent('u1', { name: 'Party', type: 'Birthday', date: '2099-01-01', attendees: 20, budget: 100 })).confirmed, true);
  assert.equal((await w.createEvent('u1', { name: 'Party', type: 'Rave', date: '2099-01-01', attendees: 20, budget: 100 })).confirmed, false);
  assert.equal((await w.updateCartLine('u1', 'L1', 5)).confirmed, true);
  assert.equal((await w.updateCartLine('u1', 'L9', 5)).confirmed, false, 'unknown line');
  assert.equal((await w.updateCartLine('u1', 'L1', null)).confirmed, true);
  assert.deepEqual(writes, ['update', 'event', 'qty', 'remove']);
});

test('RFQ: requirements must exist, the expiry must be future, every supplier must be approved', async () => {
  const { w, writes } = setup({ id: 'u1', role: 'customer' }, { s1: 'approved', s2: 'suspended' });
  assert.equal((await w.createRfq('u1', 'e1', ['r9'], ['s1'], '2099-01-01')).confirmed, false);
  assert.equal((await w.createRfq('u1', 'e1', ['r1'], ['s1'], '2000-01-01')).confirmed, false);
  assert.equal((await w.createRfq('u1', 'e1', ['r1'], ['s1', 's2'], '2099-01-01')).confirmed, false);
  assert.deepEqual(writes, []);
  assert.equal((await w.createRfq('u1', 'e1', ['r1'], ['s1', 's1'], '2099-01-01')).confirmed, true);
  assert.deepEqual(writes, ['rfq']);
});

test('read tools never write', async () => {
  const { w, writes } = setup({ id: 'u1', role: 'customer' });
  await w.suggestions('u1');
  await w.compareQuotations('u1', 'e1');
  assert.deepEqual(writes, []);
});
