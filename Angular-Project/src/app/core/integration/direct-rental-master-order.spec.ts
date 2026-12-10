// R-06: the real PaymentComponent (direct single-rental checkout) with the real MasterOrderService and the real reconciliation.
// Flow since PR #49 (Yaqeen, PAY-02/RENT-06): the request creates ONE pending rental with delivery and no payment; after the supplier
// approves, the customer pays (`rentalId`) and the payment is added to the checkout's ONE master order. Retries never duplicate either.
import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PaymentComponent } from '../../features/customer/cart/pages/payment/payment.component';
import { MasterOrderService } from '../../features/customer/cart/master-order.service';
import { AuthService } from '../auth/auth.service';
import { reconcileMaster, rentalMasterTotals } from './master-order-reconcile';
import { rentalCost } from '../../features/customer/rentals/rental-estimate';

const terms = { dailyPrice: 10, weeklyPrice: null, minDays: 1, maxDays: 30, deposit: 25, deliveryFee: 5, lateFeePerDay: 2, terms: [], earlyReturnPolicy: 'no_refund' };
const product = (availability: unknown = null) => ({ id: 'p1', name: 'Stage', companyId: 'c1', offerType: 'rent', status: 'published', stock: { forRent: 4 }, rental: terms, availability });
const cost = rentalCost(terms as never, 3, 2, true); // 3 nights, 2 units, delivered

function setup(opts: { availability?: unknown; failMasterPost?: boolean; rentalId?: string } = {}) {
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
    put: (url: string, body: Record<string, unknown>) => {
      const m = masters.find((x) => url.endsWith(`/${x['id']}`));
      if (m) Object.assign(m, body);
      return of(m);
    },
  };
  const auth = { user: () => customer };
  const injector = Injector.create({ providers: [
    { provide: MasterOrderService, useClass: MasterOrderService, deps: [HttpClient, AuthService] },
    { provide: HttpClient, useValue: http },
    { provide: AuthService, useValue: auth },
  ] });
  const queryParams: Record<string, string> = opts.rentalId
    ? { rentalId: opts.rentalId }
    : { productId: 'p1', startDate: '2099-03-01', endDate: '2099-03-04', quantity: '2', addressId: 'a1', checkoutId: 'chk-direct-0001', amount: String(cost.total) };
  const route = { snapshot: { queryParams, queryParamMap: { get: () => null } } };
  const navigations: unknown[][] = [];
  const rentalService = {
    getByCustomer: async () => rentals,
    getRentalProduct: async () => product(opts.availability ?? null),
    getByProduct: async () => [],
    getById: async (id: string) => rentals.find((r) => r['id'] === id) ?? null,
    create: async (body: Record<string, unknown>) => { const saved = { ...body, id: `r${rentals.length + 1}` }; rentals.push(saved); return saved; },
    // the real service checks the approved status and returns an already-paid rental unchanged (no second payment)
    payApprovedRental: async (id: string, _customerId: string, method: string) => {
      const r = rentals.find((x) => x['id'] === id)!;
      if (r['status'] !== 'approved') throw new Error('This rental is not awaiting payment.');
      const pricing = r['pricing'] as { total: number; currency: string };
      r['payment'] ??= { provider: 'mock', method, status: 'paid', amount: pricing.total, currency: 'JOD', transactionRef: `MOCK-RENTAL-${id}`, paidAt: '2099-02-01T10:00:00Z', refunds: [] };
      return r;
    },
  };
  const users = { getById: async () => ({ addresses: [{ id: 'a1', line1: 'Street 1', city: 'Amman' }] }) };
  const events = { getAccessibleEvents: () => of([]) };
  const c = new PaymentComponent(route as never, { navigate: async (cmd: unknown[]) => { navigations.push(cmd); return true; } } as never, auth as never,
    users as never, rentalService as never, {} as never, events as never, injector.get(MasterOrderService));
  c.method = 'cash';
  return { c, masters, rentals, navigations, rentalService };
}

test('R-06: a direct rental request creates exactly one pending rental, unpaid and without a master order; a retry adds nothing', async () => {
  const { c, masters, rentals, navigations } = setup();
  await c.pay();
  assert.equal(c.message, '');
  assert.equal(rentals.length, 1);
  const r = rentals[0] as { status: string; payment?: unknown; checkoutId: string; pricing: { total: number }; delivery: { method: string } };
  assert.deepEqual([r.status, r.payment, r.checkoutId, r.pricing.total, r.delivery.method], ['pending', undefined, 'chk-direct-0001', cost.total, 'delivery']);
  assert.equal(masters.length, 0, 'nothing is paid yet, so there is no master order');
  assert.deepEqual(navigations.at(-1), ['/rentals/confirmation', 'r1']);
  await c.pay();
  assert.equal(rentals.length, 1, 'the same checkoutId never creates a second rental');
  assert.equal(masters.length, 0);
});

test('R-06: paying the approved rental creates one master order that reconciles; paying again or retrying never duplicates it', async () => {
  const request = setup();
  await request.c.pay();
  const rental = request.rentals[0]!;
  rental['status'] = 'approved'; // the supplier accepted the request
  const pay = setup({ rentalId: 'r1', failMasterPost: true });
  pay.rentals.push(rental);
  await pay.c.pay(); // the master order save fails: the customer is told, the payment stays recorded
  assert.notEqual(pay.c.message, '');
  assert.equal(pay.masters.length, 0);
  await pay.c.pay(); // retry: the already-paid rental is returned unchanged and the master order is created once
  assert.equal(pay.c.message, '');
  assert.equal(pay.masters.length, 1);
  await pay.c.pay(); // paying again: the allocation is already there
  assert.equal(pay.masters.length, 1);
  const master = pay.masters[0] as { checkoutId: string; totals: NonNullable<ReturnType<typeof rentalMasterTotals>>; allocations: { type: string; id: string; amount: number }[] };
  assert.equal(master.checkoutId, 'chk-direct-0001');
  assert.deepEqual(master.totals, rentalMasterTotals((rental as { pricing: never }).pricing));
  assert.deepEqual(master.allocations.map((a) => [a.type, a.id, a.amount]), [['rental', 'r1', cost.total]]);
  const child = { id: 'r1', kind: 'rental', label: 'RNT', status: 'approved', total: cost.total, paymentStatus: 'paid' };
  assert.equal(reconcileMaster(master.totals, [child] as never).state, 'match');
  assert.deepEqual(pay.navigations.at(-1), ['/rentals/order', 'r1']);
});

test('R-06: the direct rental request refuses a blocked period like the cart checkout', async () => {
  const { c, masters, rentals } = setup({ availability: { from: null, to: null, blocked: [{ from: '2099-03-02', to: '2099-03-02', reason: 'Maintenance' }] } });
  await c.pay();
  assert.notEqual(c.message, '');
  assert.equal(rentals.length, 0);
  assert.equal(masters.length, 0);
});
