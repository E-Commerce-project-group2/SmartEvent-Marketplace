// R-06: the real PaymentComponent (direct single-rental checkout) with the real MasterOrderService and the real reconciliation.
// One checkoutId -> one rental -> one master order; a retry never writes a second master order or rental; reconciliation matches.
import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PaymentComponent } from '../../features/customer/cart/pages/payment/payment.component';
import { MasterOrderService } from '../../features/customer/cart/master-order.service';
import { AuthService } from '../auth/auth.service';
import { reconcileMaster } from './master-order-reconcile';
import { rentalCost } from '../../features/customer/rentals/rental-estimate';

const terms = { dailyPrice: 10, weeklyPrice: null, minDays: 1, maxDays: 30, deposit: 25, deliveryFee: 5, lateFeePerDay: 2, terms: [], earlyReturnPolicy: 'no_refund' };
const product = (availability: unknown = null) => ({ id: 'p1', name: 'Stage', companyId: 'c1', offerType: 'rent', status: 'published', stock: { forRent: 4 }, rental: terms, availability });

function setup(opts: { availability?: unknown; failMasterPost?: boolean } = {}) {
  const customer = { id: 'u1', role: 'customer' };
  const masters: Record<string, unknown>[] = [];
  const rentals: Record<string, unknown>[] = [];
  let failPost = !!opts.failMasterPost;
  const http = {
    get: (_url: string, o: { params: { checkoutId: string } }) => {
      const rows = masters.filter((m) => m['checkoutId'] === o.params.checkoutId);
      return rows.length ? of(rows) : throwError(() => new HttpErrorResponse({ status: 404 })); // MockAPI: filtered, no match
    },
    post: (_url: string, body: Record<string, unknown>) => {
      if (failPost) { failPost = false; return throwError(() => new HttpErrorResponse({ status: 500 })); }
      masters.push({ ...body, id: `m${masters.length + 1}` });
      return of(body);
    },
  };
  const auth = { user: () => customer };
  const injector = Injector.create({ providers: [
    { provide: MasterOrderService, useClass: MasterOrderService, deps: [HttpClient, AuthService] },
    { provide: HttpClient, useValue: http },
    { provide: AuthService, useValue: auth },
  ] });
  const amount = rentalCost(terms as never, 3, 2, false).total; // pickup: no delivery fee
  const route = { snapshot: { queryParams: { productId: 'p1', startDate: '2099-03-01', endDate: '2099-03-04', quantity: '2', method: 'pickup', checkoutId: 'chk-direct-0001', amount: String(amount) }, queryParamMap: { get: () => null } } };
  const navigations: unknown[][] = [];
  const rentalService = {
    getByCustomer: async () => rentals,
    getRentalProduct: async () => product(opts.availability ?? null),
    getByProduct: async () => [],
    create: async (body: Record<string, unknown>) => { const saved = { ...body, id: `r${rentals.length + 1}` }; rentals.push(saved); return saved; },
  };
  const c = new PaymentComponent(route as never, { navigate: async (cmd: unknown[]) => { navigations.push(cmd); return true; } } as never, auth as never,
    { getById: async () => null } as never, rentalService as never, {} as never, {} as never, injector.get(MasterOrderService));
  c.method = 'cash';
  return { c, masters, rentals, navigations };
}

test('R-06: a direct rental payment creates exactly one rental and one master order that reconciles', async () => {
  const { c, masters, rentals, navigations } = setup();
  await c.pay();
  assert.equal(c.message, '');
  assert.equal(rentals.length, 1);
  assert.equal(masters.length, 1);
  const master = masters[0] as { checkoutId: string; totals: { subtotal: number; deliveryFees: number; deposit: number; total: number; currency: string; discount: number } };
  assert.equal(master.checkoutId, 'chk-direct-0001');
  assert.deepEqual(master.totals, { currency: 'JOD', subtotal: 60, discount: 0, deliveryFees: 0, deposit: 25, total: 60 });
  const r = rentals[0] as { id: string; pricing: { total: number } };
  assert.equal(reconcileMaster(master.totals, [{ id: r.id, kind: 'rental', label: 'RNT', status: 'pending', total: r.pricing.total, paymentStatus: 'paid' }]).state, 'match');
  assert.deepEqual(navigations.at(-1), ['/rentals/confirmation', 'r1']);
  // paying again with the same checkout: no second rental, no second master order
  await c.pay();
  assert.equal(rentals.length, 1);
  assert.equal(masters.length, 1);
});

test('R-06: if the master order cannot be saved, the customer is told and a retry completes it without a second rental', async () => {
  const { c, masters, rentals } = setup({ failMasterPost: true });
  await c.pay();
  assert.match(c.message, /rental is saved/);
  assert.equal(rentals.length, 1);
  assert.equal(masters.length, 0);
  await c.pay();
  assert.equal(rentals.length, 1);
  assert.equal(masters.length, 1);
});

test('R-06: the direct rental payment refuses a blocked period like the cart checkout', async () => {
  const { c, masters, rentals } = setup({ availability: { from: null, to: null, blocked: [{ from: '2099-03-02', to: '2099-03-02', reason: 'Maintenance' }] } });
  await c.pay();
  assert.notEqual(c.message, '');
  assert.equal(rentals.length, 0);
  assert.equal(masters.length, 0);
});
