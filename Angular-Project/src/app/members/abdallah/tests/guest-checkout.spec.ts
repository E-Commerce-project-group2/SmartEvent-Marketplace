// Guest shopping flow, checkout side: who may check out, and what is checked again when a guest cart becomes an order.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CartCheckoutService } from '../../../features/customer/cart/cart-checkout.service';
import type { Cart, CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';
import { cartBuy, cartRent, chair, day, reservation } from './fixtures';

interface World {
  items: CartLine[];
  products: Record<string, Product | null>;
  approved: string[];
  rentals: ReturnType<typeof reservation>[];
  user: { id: string; role: string } | null;
}

function service(world: World) {
  const carts = { open: async (): Promise<Cart> => ({ id: 'c', userId: 'u1', items: world.items, updatedAt: '' }), get: async () => null, remove: async () => ({}) };
  const products = { getById: async (id: string) => world.products[id] ?? null };
  const rentals = { getByProduct: async () => world.rentals, getByCustomer: async () => [], create: async () => ({}) };
  const companies = { listPublic: async () => world.approved.map((id) => ({ id })) };
  const auth = { user: () => world.user };
  const none = {};
  return new CartCheckoutService(carts as never, products as never, none as never, { getByCustomer: async () => [], create: async () => ({ id: 'o' }) } as never,
    rentals as never, none as never, none as never, none as never, auth as never, companies as never);
}

const world = (over: Partial<World> = {}): World => ({
  items: [cartBuy(2)], products: { '1': chair() }, approved: ['1'], rentals: [], user: { id: 'u1', role: 'customer' }, ...over,
});

test('quote: an approved supplier, a published product and enough stock give a priced quote', async () => {
  const q = await service(world()).quote('u1');
  assert.equal(q.lines.length, 1);
  assert.equal(q.total, 64);
});

test('quote: nobody signed in, or another account, cannot check out; a company or admin account cannot either', async () => {
  await assert.rejects(() => service(world({ user: null })).quote('u1'), /customer account/);
  await assert.rejects(() => service(world({ user: { id: 'u2', role: 'customer' } })).quote('u1'), /customer account/);
  for (const role of ['company', 'admin', 'service_provider']) {
    await assert.rejects(() => service(world({ user: { id: 'u1', role } })).quote('u1'), /customer account/, role);
  }
});

test('quote: a supplier that is suspended or not approved stops the checkout and names the product', async () => {
  await assert.rejects(() => service(world({ approved: [] })).quote('u1'), /^Error: Supplier not approved: Banquet Chair$/);
  await assert.rejects(() => service(world({ approved: ['2'] })).quote('u1'), /Supplier not approved/);
});

test('quote: an unpublished, inactive or missing product stops the checkout', async () => {
  await assert.rejects(() => service(world({ products: { '1': chair({ status: 'draft' } as never) } })).quote('u1'), /unavailable/);
  await assert.rejects(() => service(world({ products: { '1': chair({ isActive: false }) } })).quote('u1'), /unavailable/);
  await assert.rejects(() => service(world({ products: { '1': null } })).quote('u1'), /unavailable/);
});

test('quote: a combined quantity above the sale stock is refused, never trimmed', async () => {
  // 7 from the customer's own cart plus 5 from the guest cart, merged into one line of 12, with 10 for sale
  await assert.rejects(() => service(world({ items: [cartBuy(12)] })).quote('u1'), /Not enough sale stock for Banquet Chair/);
  assert.equal((await service(world({ items: [cartBuy(10)] })).quote('u1')).lines[0]!.item.quantity, 10);
});

test('quote: the same rental product on different dates is two lines; dates that overlap share the rental stock', async () => {
  const a = cartRent(day(10), day(12), 6);
  const b = cartRent(day(30), day(33), 6);
  const apart = await service(world({ items: [a, b] })).quote('u1');
  assert.equal(apart.lines.length, 2, 'different dates: 6 + 6 units never need more than 10 at once');
  const overlap = cartRent(day(11), day(13), 6);
  await assert.rejects(() => service(world({ items: [a, overlap] })).quote('u1'), /Not enough rental stock/);
});

test('quote: another customer rental on the dates is respected', async () => {
  const line = cartRent(day(10), day(12), 6);
  await assert.rejects(() => service(world({ items: [line], rentals: [reservation(day(10), day(12), 6, 'approved')] })).quote('u1'), /Not enough rental stock/);
});

test('pay: only the signed-in customer who owns the checkout can pay', async () => {
  const draft = { id: 'd', customerId: 'u1', address: {}, quoteKey: 'k', lines: [], total: 0 } as never;
  await assert.rejects(() => service(world({ user: null })).pay(draft, 'card'), /customer account/);
  await assert.rejects(() => service(world({ user: { id: 'u1', role: 'company' } })).pay(draft, 'card'), /customer account/);
});
