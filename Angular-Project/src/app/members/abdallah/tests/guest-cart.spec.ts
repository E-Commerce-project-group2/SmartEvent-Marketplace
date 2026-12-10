// Guest shopping flow: the guest cart in the browser, the merge into a customer's cart, and the rules around it.
import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, signal, ɵINJECTOR_SCOPE as INJECTOR_SCOPE } from '@angular/core';
import type { EnvironmentInjector, Provider } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../../../core/auth/auth.service';
import type { Cart, CartLine } from '../../../core/models/cart.model';
import { isCartLine, lineKey, mergeCartLines } from '../../../core/services/cart-merge';
import { CartService } from '../../../core/services/cart.service';
import { NADA_MOCK_API } from '../../../core/services/nada-mock-api';
import { landingUrl, safeReturnUrl } from '../../../core/auth/auth.models';
import type { AppUser } from '../../../core/auth/auth.models';
import { buyLineId, rentLineId } from '../products/product-rules';

const buy = (productId: string, quantity = 1, price = 10): CartLine =>
  ({ lineId: buyLineId(productId), productId, mode: 'buy', quantity, rental: null, unitPriceAtAdd: price, eventId: null, addedAt: '2026-12-01T10:00:00.000Z' });
const rent = (productId: string, startDate: string, endDate: string, quantity = 1, price = 5): CartLine =>
  ({ lineId: rentLineId(productId, startDate, endDate), productId, mode: 'rent', quantity, rental: { startDate, endDate }, unitPriceAtAdd: price, eventId: null, addedAt: '2026-12-01T10:00:00.000Z' });

// ---- the pure merge -----------------------------------------------------------------------------------------------------

test('merge: a guest line the customer already has is added to it, a new one is appended, nothing is dropped', () => {
  const existing = [buy('1', 2, 10), buy('2', 1)];
  const guest = [buy('1', 3, 99), buy('3', 4)];
  const { items, lines, combined } = mergeCartLines(existing, guest);
  assert.deepEqual(items.map((i) => [i.productId, i.quantity]), [['1', 5], ['2', 1], ['3', 4]]);
  assert.equal(items[0]!.unitPriceAtAdd, 10, "the customer's line keeps its own price and id");
  assert.equal(combined, 1);
  assert.deepEqual(lines.map((l) => [l.productId, l.before, l.added, l.after]), [['1', 2, 3, 5], ['3', 0, 4, 4]]);
  assert.equal(existing[0]!.quantity, 2, 'the inputs are not changed');
});

test('merge: the same rental product on different dates stays two lines; on the same dates it is one line', () => {
  const split = mergeCartLines([rent('7', '2027-01-10', '2027-01-12', 2)], [rent('7', '2027-02-01', '2027-02-03', 1)]);
  assert.equal(split.items.length, 2);
  assert.equal(split.combined, 0);
  const same = mergeCartLines([rent('7', '2027-01-10', '2027-01-12', 2)], [rent('7', '2027-01-10', '2027-01-12', 3)]);
  assert.deepEqual(same.items.map((i) => i.quantity), [5]);
  assert.equal(same.combined, 1);
});

test('merge: buying and renting the same product are different lines', () => {
  const { items } = mergeCartLines([buy('4', 1)], [rent('4', '2027-01-10', '2027-01-12', 1)]);
  assert.equal(items.length, 2);
  assert.notEqual(lineKey(items[0]!), lineKey(items[1]!));
});

test('merge: two guest lines with the same key (a damaged copy) are added together, not duplicated', () => {
  const { items } = mergeCartLines([], [buy('1', 1), buy('1', 2)]);
  assert.deepEqual(items.map((i) => i.quantity), [3]);
});

test('merge: an empty guest cart changes nothing', () => {
  const existing = [buy('1', 2)];
  const { items, lines } = mergeCartLines(existing, []);
  assert.deepEqual(items, existing);
  assert.equal(lines.length, 0);
});

test('isCartLine accepts a real line and refuses a damaged one', () => {
  assert.equal(isCartLine(buy('1')), true);
  assert.equal(isCartLine(rent('1', '2027-01-01', '2027-01-02')), true);
  for (const bad of [null, 5, 'x', {}, { ...buy('1'), quantity: '2' }, { ...buy('1'), mode: 'lease' }, { ...buy('1'), rental: { startDate: 1 } }]) assert.equal(isCartLine(bad), false, JSON.stringify(bad));
});

// ---- the service, with an in-memory MockAPI and browser storage ---------------------------------------------------------

class Storage {
  private data = new Map<string, string>();
  fail = false;
  getItem(k: string): string | null { return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.fail) throw new Error('quota'); this.data.set(k, String(v)); }
  removeItem(k: string): void { this.data.delete(k); }
}

const customer = (id = 'c1'): AppUser =>
  ({ id, firebaseUid: 'f', email: 'a@b.co', name: 'A', phone: '', avatar: '', role: 'customer', status: 'active', statusReason: '', companyId: null, serviceCategoryId: null, emailVerified: true });

function setup(user: AppUser | null, stored: Cart[] = []) {
  const storage = new Storage();
  const g = globalThis as Record<string, unknown>;
  g['localStorage'] = storage;
  g['window'] = { addEventListener: () => {}, removeEventListener: () => {} };
  const carts = [...stored];
  const writes: Cart[] = [];
  const api = {
    list: async (_resource: string, query: { userId?: string }) => carts.filter((c) => !query?.userId || c.userId === query.userId),
    create: async (_r: string, body: Omit<Cart, 'id'>) => { const row = { ...body, id: `cart-${carts.length + 1}` } as Cart; carts.push(row); writes.push(row); return row; },
    update: async (_r: string, id: string, body: Partial<Cart>) => { const i = carts.findIndex((c) => c.id === id); carts[i] = { ...carts[i]!, ...body } as Cart; writes.push(carts[i]!); return carts[i]!; },
  };
  const userSignal = signal<AppUser | null>(user);
  const providers: Provider[] = [
    { provide: INJECTOR_SCOPE, useValue: 'root' },
    { provide: NADA_MOCK_API, useValue: api },
    { provide: AuthService, useValue: { user: userSignal } },
  ];
  const injector = createEnvironmentInjector(providers, undefined as unknown as EnvironmentInjector);
  return { storage, carts, writes, userSignal, injector };
}

// CartService reads its dependencies with inject(): build it inside an injection context
function make(user: AppUser | null, stored: Cart[] = []) {
  const parts = setup(user, stored);
  const service = runInInjectionContext(parts.injector, () => new CartService());
  return { ...parts, cart: service };
}

test('guest: add, change quantity and remove work without any MockAPI call, and survive a reload', () => {
  const t = make(null);
  t.cart.addAsGuest(buy('1', 2));
  t.cart.addAsGuest(rent('7', '2027-01-10', '2027-01-12', 1));
  assert.equal(t.cart.count(), 3);
  t.cart.setGuestQuantity(buyLineId('1'), 5);
  assert.equal(t.cart.guestCart().items.find((i) => i.productId === '1')!.quantity, 5);
  assert.equal(t.cart.count(), 6);
  // a reload: a new service reads the same browser storage
  const reloaded = runInInjectionContext(t.injector, () => new CartService());
  assert.equal(reloaded.guestItems().length, 2);
  assert.equal(reloaded.count(), 6);
  t.cart.removeGuest(rentLineId('7', '2027-01-10', '2027-01-12'));
  assert.deepEqual(t.cart.guestItems().map((i) => i.productId), ['1']);
  t.cart.removeGuest(buyLineId('1'));
  assert.equal(t.storage.getItem('ensemble.guest-cart'), null, 'an empty cart leaves no entry behind');
  assert.equal(t.writes.length, 0, 'a guest never writes to MockAPI, so nothing is reserved and no order exists');
});

test('guest: a duplicate line is refused with a message, a bad quantity or rental period is refused', () => {
  const t = make(null);
  t.cart.addAsGuest(buy('1'));
  assert.throws(() => t.cart.addAsGuest(buy('1')), /already in the cart/);
  assert.throws(() => t.cart.setGuestQuantity(buyLineId('1'), 0), /positive whole number/);
  assert.throws(() => t.cart.setGuestQuantity(buyLineId('1'), 1.5), /positive whole number/);
  assert.throws(() => t.cart.addAsGuest(rent('2', '2027-01-12', '2027-01-10')), /end date/);
  assert.equal(t.cart.guestItems().length, 1);
});

test('guest: a full or blocked browser store is reported, and the cart keeps what it had', () => {
  const t = make(null);
  t.cart.addAsGuest(buy('1'));
  t.storage.fail = true;
  assert.throws(() => t.cart.addAsGuest(buy('2')), /could not be saved on this device/);
  t.storage.fail = false;
  assert.deepEqual(t.cart.guestItems().map((i) => i.productId), ['1']);
});

test('guest: damaged entries in the browser store are ignored, real lines are kept', () => {
  const t = make(null);
  t.storage.setItem('ensemble.guest-cart', JSON.stringify([buy('1'), { nonsense: true }, null]));
  assert.deepEqual(t.cart.guestItems().map((i) => i.productId), ['1']);
  t.storage.setItem('ensemble.guest-cart', '{not json');
  assert.deepEqual(t.cart.guestItems(), []);
});

test('customer sign in: the guest cart is merged into the saved cart, matching lines are added, rentals on other dates stay separate', async () => {
  const saved: Cart = { id: 'cart-9', userId: 'c1', items: [buy('1', 2), rent('7', '2027-01-10', '2027-01-12', 1)], updatedAt: 'x' };
  const t = make(customer('c1'), [saved]);
  t.cart.addAsGuest(buy('1', 3));
  t.cart.addAsGuest(rent('7', '2027-01-10', '2027-01-12', 2));
  t.cart.addAsGuest(rent('7', '2027-03-01', '2027-03-04', 1));
  t.cart.addAsGuest(buy('5', 1));
  const result = await t.cart.open('c1');
  assert.deepEqual(result!.items.map((i) => [i.lineId, i.quantity]), [
    [buyLineId('1'), 5],
    [rentLineId('7', '2027-01-10', '2027-01-12'), 3],
    [rentLineId('7', '2027-03-01', '2027-03-04'), 1],
    [buyLineId('5'), 1],
  ]);
  assert.deepEqual(t.cart.guestItems(), [], 'the guest cart is emptied only after the saved cart holds every line');
  assert.equal(t.cart.mergeNotice()!.combined, 2);
  assert.equal(t.cart.mergeNotice()!.lines.length, 4);
  assert.equal(t.writes.length, 1, 'one save for the whole merge');
});

test('customer sign in: opening the cart twice at once merges the guest lines once (no doubled quantities)', async () => {
  const t = make(customer('c1'), [{ id: 'cart-1', userId: 'c1', items: [buy('1', 2)], updatedAt: 'x' }]);
  t.cart.addAsGuest(buy('1', 3));
  const [a, b] = await Promise.all([t.cart.open('c1'), t.cart.open('c1')]);
  assert.equal(a!.items[0]!.quantity, 5);
  assert.equal(b!.items[0]!.quantity, 5);
  assert.equal(t.carts[0]!.items[0]!.quantity, 5);
});

test('customer sign in: a guest cart with no saved cart creates one', async () => {
  const t = make(customer('c2'));
  t.cart.addAsGuest(buy('8', 2));
  const result = await t.cart.open('c2');
  assert.equal(result!.userId, 'c2');
  assert.deepEqual(result!.items.map((i) => i.quantity), [2]);
  assert.equal(t.carts.length, 1);
});

test('a merge that cannot be saved leaves the guest cart where it is', async () => {
  const t = make(customer('c1'));
  t.cart.addAsGuest(buy('1', 1));
  const failing = runInInjectionContext(t.injector, () => new CartService());
  (failing as unknown as { api: { create: () => Promise<never> } }).api.create = async () => { throw new Error('network'); };
  await assert.rejects(() => failing.open('c1'), /network/);
  assert.deepEqual(failing.guestItems().map((i) => i.productId), ['1']);
});

test('admin, company and provider accounts never take the guest cart', async () => {
  for (const role of ['admin', 'company', 'service_provider'] as const) {
    const t = make({ ...customer('u9'), role });
    t.cart.addAsGuest(buy('1', 2));
    const result = await t.cart.open('u9');
    assert.equal(result, null, role);
    assert.equal(t.cart.guestItems().length, 1, `${role}: the guest cart stays in the browser`);
    assert.equal(t.writes.length, 0, role);
    assert.equal(t.cart.mergeNotice(), null, role);
  }
});

// ---- return URL through sign in, registration and enrollment ------------------------------------------------------------

test('a customer returns to checkout; other roles never follow a cart address', () => {
  assert.equal(safeReturnUrl('customer', '/cart/checkout'), '/cart/checkout');
  assert.equal(safeReturnUrl('customer', '/cart'), '/cart');
  for (const role of ['admin', 'company', 'service_provider'] as const) {
    assert.equal(safeReturnUrl(role, '/cart/checkout'), null, role);
    assert.equal(safeReturnUrl(role, '/cart'), null, role);
    assert.equal(safeReturnUrl(role, '/products'), '/products', role);
  }
  const me = customer();
  assert.equal(landingUrl(me, '/cart/checkout'), '/cart/checkout');
  assert.equal(landingUrl({ ...me, role: 'company' }, '/cart/checkout'), landingUrl({ ...me, role: 'company' }));
});
