import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { CompanyService } from '../data/company.service';
import type { Product } from '../models/product.model';
import { CartService } from '../services/cart.service';
import { ProductService } from '../services/product.service';
import { AiCartService, checkCartProposal, sameProposal } from './ai-cart-proposal';
import type { ProposalFacts } from './ai-cart-proposal';

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', companyId: 'c1', categoryId: '8', name: 'Chair', description: '', images: [], offerType: 'both', sale: { price: 12, currency: 'JOD' },
  rental: { dailyPrice: 2, weeklyPrice: null, minDays: 1, maxDays: 30, deposit: 0, deliveryFee: 5, lateFeePerDay: 1, earlyReturnPolicy: 'no_refund', terms: [] },
  stock: { forSale: 5, forRent: 10 }, condition: 'good', conditionNote: '', specs: {} as Product['specs'], tags: [], location: { city: 'Amman' }, rating: { avg: 0, count: 0 },
  status: 'published', isActive: true, createdAt: '', updatedAt: '', ...over,
} as Product);
const facts = (over: Partial<ProposalFacts> = {}): ProposalFacts => ({ product: product(), companyStatus: 'approved', reservations: [], ...over });
const buy = { productId: 'p1', mode: 'buy' as const, quantity: 2 };
const rent = { productId: 'p1', mode: 'rent' as const, quantity: 3, startDate: future(5), endDate: future(8) };

test('a valid purchase gets the real price and total', () => {
  const r = checkCartProposal(buy, facts());
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.proposal.unitPrice, r.proposal.estimatedTotal, r.proposal.unitsAvailable], [12, 24, 5]);
});

test('a valid rental is priced by the rental calculator (3 chairs x 2 JOD x 3 days = 18)', () => {
  const r = checkCartProposal(rent, facts());
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.proposal.estimatedTotal, 18);
});

test('refused: unknown product, hidden product, unapproved company, wrong mode', () => {
  const reasons = (i: Parameters<typeof checkCartProposal>[0], f: ProposalFacts) => { const r = checkCartProposal(i, f); assert.equal(r.ok, false); return r.ok ? '' : r.reason; };
  assert.match(reasons(buy, facts({ product: null })), /not available/);
  assert.match(reasons(buy, facts({ product: product({ status: 'suspended' }) })), /not available/);
  assert.match(reasons(buy, facts({ companyStatus: 'suspended' })), /not approved/);
  assert.match(reasons(buy, facts({ companyStatus: null })), /not approved/);
  assert.match(reasons(buy, facts({ product: product({ offerType: 'rent', sale: null }) })), /only for rent/);
  assert.match(reasons(rent, facts({ product: product({ offerType: 'sale', rental: null }) })), /only for sale/);
  assert.match(reasons({ ...buy, productId: '' }, facts()), /Unknown product/);
});

test('refused: invalid or too large quantities', () => {
  for (const quantity of [0, -1, 1.5, NaN, 99]) assert.equal(checkCartProposal({ ...buy, quantity }, facts()).ok, false, String(quantity));
  assert.equal(checkCartProposal({ ...rent, quantity: 11 }, facts()).ok, false);
});

test('refused: bad rental dates and dates that are already taken', () => {
  assert.equal(checkCartProposal({ ...rent, startDate: future(8), endDate: future(5) }, facts()).ok, false);
  assert.equal(checkCartProposal({ ...rent, startDate: '2020-01-01', endDate: '2020-01-03' }, facts()).ok, false, 'past');
  assert.equal(checkCartProposal({ ...rent, startDate: null, endDate: null }, facts()).ok, false);
  const taken = [{ quantity: 9, status: 'approved', period: { startDate: future(4), endDate: future(9) } }];
  const r = checkCartProposal(rent, facts({ reservations: taken }));
  assert.equal(r.ok, false);
  assert.equal(checkCartProposal({ ...rent, quantity: 1 }, facts({ reservations: taken })).ok, true, 'one unit is still free');
});

test('sameProposal detects a changed price or stock window', () => {
  const a = checkCartProposal(buy, facts());
  const b = checkCartProposal(buy, facts({ product: product({ sale: { price: 13, currency: 'JOD' } }) }));
  assert.ok(a.ok && b.ok);
  if (a.ok && b.ok) { assert.equal(sameProposal(a.proposal, a.proposal), true); assert.equal(sameProposal(a.proposal, b.proposal), false); }
});

function service(opts: { cartAdd?: (userId: string, line: unknown) => Promise<unknown>; p?: Product | null; status?: string | null } = {}) {
  const calls: unknown[] = [];
  const injector = Injector.create({
    providers: [
      { provide: AiCartService, useClass: AiCartService, deps: [] },
      { provide: ProductService, useValue: { getById: async () => (opts.p === undefined ? product() : opts.p) } },
      { provide: CompanyService, useValue: { getStatus: async () => (opts.status === undefined ? 'approved' : opts.status) } },
      { provide: RentalService, useValue: { getByProduct: async () => [] } },
      { provide: CartService, useValue: { add: opts.cartAdd ?? (async (_u: string, line: { lineId: string }) => { calls.push(line); return { items: [line] }; }) } },
    ],
  });
  return { svc: injector.get(AiCartService), calls };
}

test('add: runs the existing CartService once and reports success only when the cart kept the line', async () => {
  const { svc, calls } = service();
  const r = await svc.add('u1', buy);
  assert.equal(r.confirmed, true);
  assert.equal(calls.length, 1);
  assert.deepEqual([(calls[0] as { mode: string }).mode, (calls[0] as { quantity: number }).quantity, (calls[0] as { unitPriceAtAdd: number }).unitPriceAtAdd], ['buy', 2, 12]);
});

test('add: a cart that refuses or drops the item is never reported as added', async () => {
  assert.equal((await service({ cartAdd: async () => { throw new Error('This item is already in the cart.'); } }).svc.add('u1', buy)).confirmed, false);
  const dropped = await service({ cartAdd: async () => ({ items: [] }) }).svc.add('u1', buy);
  assert.equal(dropped.confirmed, false);
  assert.match(dropped.message, /did not keep/);
});

test('add: nothing is added when the product disappeared, the company was suspended or the price changed after the preview', async () => {
  const gone = service({ p: null });
  assert.equal((await gone.svc.add('u1', buy)).confirmed, false);
  assert.equal(gone.calls.length, 0);
  const suspended = service({ status: 'suspended' });
  assert.equal((await suspended.svc.add('u1', buy)).confirmed, false);
  const shownBefore = checkCartProposal(buy, facts({ product: product({ sale: { price: 10, currency: 'JOD' } }) }));
  assert.ok(shownBefore.ok);
  const changed = service();
  const r = await changed.svc.add('u1', buy, shownBefore.ok ? shownBefore.proposal : undefined);
  assert.equal(r.confirmed, false);
  assert.match(r.message, /changed/);
  assert.equal(changed.calls.length, 0);
});
