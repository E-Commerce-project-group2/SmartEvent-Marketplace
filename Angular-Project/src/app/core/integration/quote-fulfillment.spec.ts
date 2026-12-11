import '@angular/compiler';
import { Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { of } from 'rxjs';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import type { BookingRecord } from '../models/booking.model';
import type { Product } from '../models/product.model';
import type { ServiceRecord } from '../models/service.model';
import { buildBudgetLedger } from './event-budget-ledger';
import { bookingDraftFromQuote, fulfillmentErrors, listingErrors, quoteFulfillmentProblem } from './quote-fulfillment';
import type { FulfillmentDraft, ListingRecords } from './quote-fulfillment';
import { buildSupplierQuote, canQuoteProblem, mustReissue, quoteDraftErrors, quoteTotal } from './supplier-rfq';
import type { QuoteDraft, QuoteDraftLine } from './supplier-rfq';

// Isolated fixtures: nothing is read from or written to MockAPI.
const NOW = Date.parse('2027-03-01T12:00:00Z');
const request = (over: Partial<QuoteRequest> = {}): QuoteRequest => ({
  id: '3', eventId: '12', customerId: '2', supplierIds: ['1', '9'], status: 'open', acceptedQuoteId: null,
  createdAt: '2027-03-01T08:00:00Z', expiresAt: '2027-03-10T08:00:00Z', quotes: [],
  items: [
    { itemId: 'chairs', name: 'Chairs', quantity: 100, unit: 'item', notes: null },
    { itemId: 'tables', name: 'Tables', quantity: 10, unit: 'item', notes: null },
    { itemId: 'photo', name: 'Photographer', quantity: 1, unit: 'service', notes: null },
  ],
  ...over,
});
const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', companyId: '1', status: 'published', offerType: 'both', sale: { price: 3, currency: 'JOD' },
  rental: { dailyPrice: 1, weeklyPrice: null, minDays: 1, maxDays: 14, deposit: 20, deliveryFee: 0, lateFeePerDay: 1, earlyReturnPolicy: 'no_refund', terms: [] },
  stock: { forSale: 200, forRent: 120 }, ...over,
}) as unknown as Product;
const service = (over: Partial<ServiceRecord> = {}): ServiceRecord => ({
  id: 's1', companyId: '1', serviceType: 'service', name: 'Event photography', status: 'published',
  packages: [{ id: 'pk1', name: 'Gold', price: 300, includes: [] }],
  availability: { leadTimeDays: 0, blockedDates: ['2027-04-02'], openingHours: { from: '08:00', to: '23:00' } }, ...over,
}) as unknown as ServiceRecord;
const records = (over: Partial<ListingRecords> = {}): ListingRecords => ({ products: [product()], services: [service()], bookings: [], rentalFree: () => true, ...over });

const SLOT = { eventType: 'Wedding', schedule: { date: '2027-04-01', startTime: '18:00', endTime: '22:00' }, guests: 120, location: { address: 'Rainbow St 5', city: 'Amman' }, notes: 'Arrive 1h early' };
const buy = { itemId: 'chairs', offeredQuantity: 100, unitPrice: 2, kind: 'purchase' as const, productId: 'p1' };
const rent = { itemId: 'tables', offeredQuantity: 10, unitPrice: 4, kind: 'rental' as const, productId: 'p1', rentalPeriod: { startDate: '2027-04-01', endDate: '2027-04-03' } };
const svc = { itemId: 'photo', offeredQuantity: 1, unitPrice: 300, kind: 'service' as const, serviceId: 's1', packageId: 'pk1' };
const fulfillment = { serviceId: 's1', packageId: 'pk1', ...SLOT };
const draft = (d: Partial<QuoteDraft> & { lines: QuoteDraftLine[] }): QuoteDraft => ({ terms: '50% on acceptance', validUntil: '2027-03-09T12:00:00Z', ...d });

// ---------- shape and required details ----------
test('QF-1: every offered line needs a type, and each type needs its own details', () => {
  const e = fulfillmentErrors({ lines: [{ itemId: 'chairs', offeredQuantity: 5 }, { itemId: 'tables', offeredQuantity: 1, kind: 'rental' }, { itemId: 'photo', offeredQuantity: 1, kind: 'service' }] }, NOW);
  assert.ok(e['kind-chairs'] && e['listing-tables'] && e['period-tables'] && e['listing-photo'] && e['fulfillment']);
  assert.deepEqual(fulfillmentErrors({ lines: [{ itemId: 'x', offeredQuantity: 0 }] }, NOW), {}, 'a 0-quantity line is not offered');
  assert.deepEqual(fulfillmentErrors({ lines: [buy, rent, svc], fulfillment }, NOW), {});
});

test('QF-2: rental dates, the booking slot and the money fields are checked', () => {
  const bad = (change: Partial<FulfillmentDraft>, key: string) => assert.ok(fulfillmentErrors({ lines: [buy, rent, svc], fulfillment, ...change }, NOW)[key], key);
  bad({ lines: [buy, { ...rent, rentalPeriod: { startDate: '2027-04-03', endDate: '2027-04-01' } }, svc] }, 'period-tables');
  bad({ lines: [buy, { ...rent, rentalPeriod: { startDate: '2027-02-01', endDate: '2027-02-02' } }, svc] }, 'period-tables');
  bad({ fulfillment: { ...fulfillment, schedule: { ...SLOT.schedule, endTime: '17:00' } } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, schedule: { ...SLOT.schedule, date: '2027-02-30' } } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, schedule: { ...SLOT.schedule, date: '2027-01-01' } } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, guests: 0 } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, location: { address: '', city: 'Amman' } } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, serviceId: 'other' } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, packageId: 'other' } }, 'fulfillment');
  bad({ fulfillment: { ...fulfillment, notes: 'x'.repeat(501) } }, 'fulfillment');
  bad({ fulfillment: null }, 'fulfillment');
  bad({ deliveryFee: -1 }, 'deliveryFee');
  bad({ deposit: -5 }, 'deposit');
  assert.ok(fulfillmentErrors({ lines: [buy], deposit: 10 }, NOW)['deposit'], 'a deposit needs a rental line');
  assert.ok(fulfillmentErrors({ lines: [buy], fulfillment }, NOW)['fulfillment'], 'booking details without a service line');
  assert.ok(fulfillmentErrors({ lines: [svc, { ...svc, itemId: 'photo2' }], fulfillment }, NOW)['lines'], 'one quote books one service');
});

// ---------- ownership, stock, package and slot ----------
test('QF-3: a supplier can only offer its own published listings, with a valid package, stock and a free slot', () => {
  const d = { lines: [buy, rent, svc], fulfillment };
  assert.deepEqual(listingErrors(d, '1', records(), NOW), {});
  assert.ok(listingErrors(d, '9', records(), NOW)['listing-chairs'], "another company's product");
  assert.ok(listingErrors(d, '9', records(), NOW)['listing-photo'], "another company's service");
  assert.ok(listingErrors(d, '1', records({ products: [product({ status: 'suspended' })] }), NOW)['listing-chairs']);
  assert.ok(listingErrors(d, '1', records({ products: [product({ offerType: 'rent', sale: null })] }), NOW)['listing-chairs'], 'not for sale');
  assert.ok(listingErrors(d, '1', records({ products: [product({ offerType: 'sale', rental: null })] }), NOW)['listing-tables'], 'not for rent');
  assert.ok(listingErrors(d, '1', records({ products: [product({ stock: { forSale: 50, forRent: 120 } })] }), NOW)['qty-chairs'], 'not enough for sale');
  assert.ok(listingErrors(d, '1', records({ products: [product({ stock: { forSale: 200, forRent: 5 } })] }), NOW)['qty-tables'], 'not enough for rent');
  assert.ok(listingErrors({ lines: [buy, { ...rent, rentalPeriod: { startDate: '2027-04-01', endDate: '2027-06-01' } }] }, '1', records(), NOW)['period-tables'], 'longer than the maximum rental');
  assert.ok(listingErrors(d, '1', records({ rentalFree: () => false }), NOW)['period-tables'], 'units already rented');
  assert.ok(listingErrors({ lines: [{ ...svc, packageId: 'nope' }], fulfillment: { ...fulfillment, packageId: 'nope' } }, '1', records(), NOW)['package-photo'], "package of another service");
  assert.ok(listingErrors({ lines: [{ ...svc, packageId: null }], fulfillment: { ...fulfillment, packageId: null } }, '1', records(), NOW)['package-photo'], 'package required when the service has packages');
  const taken = { id: 'b1', serviceId: 's1', status: 'confirmed', schedule: { date: '2027-04-01', startTime: '19:00', endTime: '20:00' } } as unknown as BookingRecord;
  assert.ok(listingErrors(d, '1', records({ bookings: [taken] }), NOW)['fulfillment'], 'slot already booked');
  assert.ok(listingErrors({ lines: [svc], fulfillment: { ...fulfillment, schedule: { ...SLOT.schedule, date: '2027-04-02' } } }, '1', records(), NOW)['fulfillment'], 'blocked date');
});

// ---------- the payload: one example per type ----------
const build = (d: ReturnType<typeof draft>) => buildSupplierQuote(request(), '1', d, new Date(NOW));

test('QF-4: purchase, rental, service and mixed quotes have the agreed payload; the total is lines plus one delivery fee; the deposit stays out', () => {
  const purchase = build(draft({ lines: [{ ...buy, itemId: 'chairs' }] }));
  assert.deepEqual(purchase.items[0], { itemId: 'chairs', name: 'Chairs', offeredQuantity: 100, unit: 'item', unitPrice: 2, subtotal: 200, kind: 'purchase', productId: 'p1', offerMode: 'sale' });
  const rental = build(draft({ lines: [rent], deposit: 50, deliveryFee: 15 }));
  assert.deepEqual(rental.items[0], { itemId: 'tables', name: 'Tables', offeredQuantity: 10, unit: 'item', unitPrice: 4, subtotal: 40, kind: 'rental', productId: 'p1', offerMode: 'rent', rentalPeriod: { startDate: '2027-04-01', endDate: '2027-04-03' } });
  assert.equal(rental.deposit, 50);
  assert.equal(quoteTotal(rental), 55, 'items 40 + delivery 15; the 50 deposit is not in the total');
  const service1 = build(draft({ lines: [svc], fulfillment }));
  assert.deepEqual(service1.items[0], { itemId: 'photo', name: 'Photographer', offeredQuantity: 1, unit: 'service', unitPrice: 300, subtotal: 300, kind: 'service', serviceId: 's1', packageId: 'pk1' });
  assert.deepEqual(service1.fulfillment, { serviceId: 's1', packageId: 'pk1', ...SLOT });
  const mixed = build(draft({ lines: [buy, rent, svc], fulfillment, deliveryFee: 10, deposit: 20 }));
  assert.deepEqual(mixed.items.map((i) => i.kind), ['purchase', 'rental', 'service']);
  assert.equal(quoteTotal(mixed), 550, '200 + 40 + 300 + one delivery fee of 10');
  for (const q of [purchase, rental, service1, mixed]) assert.equal(quoteFulfillmentProblem(q), '', q.id);
  // agreed version: the object is a snapshot, a later change of the draft cannot alter it
  const keep = JSON.stringify(mixed);
  fulfillment.guests = 999;
  assert.equal(JSON.stringify(mixed), keep);
  fulfillment.guests = SLOT.guests;
});

test('QF-5: a new quote without line types or booking details is refused; the builder never sends a text-only offer', () => {
  assert.throws(() => build(draft({ lines: [{ itemId: 'chairs', offeredQuantity: 5, unitPrice: 2 }] })), /purchase, equipment rental or service/);
  assert.throws(() => build(draft({ lines: [svc] })), /booking details/);
  assert.ok(quoteDraftErrors(request(), draft({ lines: [{ itemId: 'chairs', offeredQuantity: 5, unitPrice: 2 }] }), NOW)['kind-chairs']);
});

// ---------- legacy text-only offers ----------
const legacy = (): SupplierQuote => ({
  id: 'q3-1-v1', rfqId: '3', companyId: '1', version: 1, currency: 'JOD', terms: 'Old offer', revisionRequest: null,
  createdAt: '2027-02-01T00:00:00Z', validUntil: '2027-03-09T00:00:00Z',
  items: [{ itemId: 'chairs', name: 'Chairs', offeredQuantity: 100, unit: 'item', unitPrice: 2, subtotal: 200 }],
});

test('QF-6: a legacy text-only offer stays readable, cannot be accepted, and the supplier can reissue after acceptance', async () => {
  const old = legacy();
  assert.equal(quoteTotal(old), 200, 'still readable and totalled');
  assert.match(quoteFulfillmentProblem(old), /text-only/);
  const awarded = request({ status: 'awarded', acceptedQuoteId: old.id, quotes: [old] });
  assert.equal(mustReissue(awarded, '1'), true);
  assert.equal(mustReissue(awarded, '9'), false, "another company's accepted offer is not ours to reissue");
  assert.equal(canQuoteProblem(awarded, '1', NOW), '', 'the supplier may send a fulfillable version');
  assert.match(canQuoteProblem(awarded, '9', NOW), /already been awarded/);
  const fixed = buildSupplierQuote(awarded, '1', draft({ lines: [buy] }), new Date(NOW));
  assert.equal(fixed.version, 2);
  assert.equal(mustReissue({ ...awarded, quotes: [old, fixed], acceptedQuoteId: fixed.id }, '1'), false, 'a fulfillable accepted offer is final');
  assert.match(canQuoteProblem({ ...awarded, quotes: [old, fixed], acceptedQuoteId: fixed.id }, '1', NOW), /already been awarded/);

  // the customer-side service refuses to accept the text-only version, but still lets the customer ask for a revision
  const open = request({ quotes: [old] });
  const patches: unknown[] = [];
  const http = { get: () => of(open), patch: (_u: string, body: unknown) => { patches.push(body); return of(open); } };
  const svcCustomer = Injector.create({ providers: [{ provide: HttpClient, useValue: http }, { provide: QuoteRequestService, useClass: QuoteRequestService, deps: [HttpClient] }] }).get(QuoteRequestService);
  const future = Date.parse('2027-03-01T12:00:00Z');
  const realNow = Date.now;
  Date.now = () => future;
  try {
    await assert.rejects(new Promise((resolve, reject) => svcCustomer.respond('12', '2', '3', old.id, null).subscribe({ next: resolve, error: reject })), /text-only/);
    assert.equal(patches.length, 0, 'nothing is written');
    await new Promise((resolve, reject) => svcCustomer.respond('12', '2', '3', old.id, 'Please add details').subscribe({ next: resolve, error: reject }));
    assert.equal(patches.length, 1, 'a revision request is still allowed');
  } finally {
    Date.now = realNow;
  }
});

// ---------- the booking made from an accepted service quote ----------
test('QF-7: the booking draft carries the agreed slot, price and the rfqId + acceptedQuoteId link', () => {
  const q = build(draft({ lines: [svc], fulfillment, deliveryFee: 12 }));
  const awarded = request({ status: 'awarded', acceptedQuoteId: q.id, quotes: [q] });
  const b = bookingDraftFromQuote(awarded, q, service());
  assert.deepEqual([b.rfqId, b.acceptedQuoteId, b.eventId, b.customerId, b.companyId, b.serviceId], ['3', q.id, '12', '2', '1', 's1']);
  assert.deepEqual(b.schedule, SLOT.schedule);
  assert.deepEqual([b.guests, b.location, b.package], [120, SLOT.location, { id: 'pk1', name: 'Gold' }]);
  assert.deepEqual([b.pricing.total, b.pricing.base, b.pricing.currency], [312, 300, 'JOD']);
  assert.equal(b.status, 'pending');
  assert.throws(() => bookingDraftFromQuote(request({ acceptedQuoteId: 'other' }), q, service()), /not the accepted offer/);
  assert.throws(() => bookingDraftFromQuote(awarded, q, service({ companyId: '9' })), /does not belong/);
  assert.throws(() => bookingDraftFromQuote(awarded, legacy(), service()), /not the accepted|no booking details/);
});

// ---------- the budget ledger: no double counting ----------
test('QF-8: one service quote on one event is counted once in each of its three states, and again after a refresh', () => {
  const q = build(draft({ lines: [svc], fulfillment, deliveryFee: 12 }));
  const acceptedQuote = { label: 'Quotation ' + q.id, currency: q.currency, items: q.items, deliveryFee: q.deliveryFee, rfqId: '3', quoteId: q.id };
  const link = { rfqId: '3', acceptedQuoteId: q.id };
  const base = { budgetJod: 1000, orders: [], rentals: [], acceptedQuotes: [acceptedQuote] };
  const booking = { label: 'Event photography', status: 'pending', pricing: { total: 312, currency: 'JOD' }, ...link };

  // 1) accepted, no booking yet: a commitment
  const one = buildBudgetLedger({ ...base, bookings: [] });
  assert.deepEqual([one.quoted, one.confirmed, one.estimated, one.paid, one.remaining], [312, 0, 0, 0, 688]);
  // 2) the linked booking exists: counted through the booking, the quote leaves the totals and stays as history
  const two = buildBudgetLedger({ ...base, bookings: [booking] });
  // a booking the provider has not confirmed is an estimate (existing ledger rule), so it shows in remainingIfAllAccepted, not remaining
  assert.deepEqual([two.quoted, two.estimated, two.paid, two.remaining, two.remainingIfAllAccepted], [0, 312, 0, 1000, 688]);
  assert.equal(two.quoted + two.confirmed + two.estimated + two.paid, 312, 'exactly once');
  assert.deepEqual(two.quoteHistory, [{ label: acceptedQuote.label, amount: 312, reason: 'booking-counted' }]);
  const confirmed = buildBudgetLedger({ ...base, bookings: [{ ...booking, status: 'confirmed' }] });
  assert.deepEqual([confirmed.quoted, confirmed.confirmed, confirmed.remaining], [0, 312, 688]);
  // 3) paid: counted once, under paid
  const payment = { status: 'paid', currency: 'JOD', amount: 312 };
  const three = buildBudgetLedger({ ...base, bookings: [{ ...booking, status: 'confirmed', payment }] });
  assert.deepEqual([three.quoted, three.confirmed, three.estimated, three.paid, three.remaining], [0, 0, 0, 312, 688]);
  assert.deepEqual(three.lines.paid, [{ label: 'Event photography', amount: 312 }]);
  // refresh: the ledger is rebuilt from the same saved records and gives the same numbers
  assert.deepEqual(buildBudgetLedger({ ...base, bookings: [{ ...booking, status: 'confirmed', payment }] }), three);
  assert.deepEqual(buildBudgetLedger({ ...base, bookings: [booking] }), two);
});

test('QF-9: a booking matches its quote only when BOTH rfqId and acceptedQuoteId agree', () => {
  const quote = { label: 'Q', currency: 'JOD', items: [{ subtotal: 100 }], rfqId: '3', quoteId: 'q-a' };
  const base = { budgetJod: 500, orders: [], rentals: [], acceptedQuotes: [quote] };
  const pending = (link: { rfqId?: string | null; acceptedQuoteId?: string | null }) => ({ label: 'B', status: 'pending', pricing: { total: 100, currency: 'JOD' }, ...link });
  for (const link of [{ rfqId: '3' }, { acceptedQuoteId: 'q-a' }, { rfqId: '4', acceptedQuoteId: 'q-a' }, { rfqId: '3', acceptedQuoteId: 'q-b' }, {}]) {
    const l = buildBudgetLedger({ ...base, bookings: [pending(link)] });
    assert.equal(l.quoted, 100, `still a commitment: ${JSON.stringify(link)}`);
    assert.equal(l.estimated, 100, 'an unrelated booking is its own cost');
  }
  const l = buildBudgetLedger({ ...base, bookings: [pending({ rfqId: '3', acceptedQuoteId: 'q-a' })] });
  assert.equal(l.quoted, 0);
  // a cancelled linked booking is not counted and the quote does not come back (it is history)
  const gone = buildBudgetLedger({ ...base, bookings: [{ ...pending({ rfqId: '3', acceptedQuoteId: 'q-a' }), status: 'cancelled' }] });
  assert.deepEqual([gone.quoted, gone.estimated, gone.confirmed, gone.paid], [0, 0, 0, 0]);
  assert.equal(gone.quoteHistory[0].reason, 'booking-closed');
  // a paid booking whose payment was refunded: the money is not counted either way
  const refunded = buildBudgetLedger({ ...base, bookings: [{ ...pending({ rfqId: '3', acceptedQuoteId: 'q-a' }), status: 'cancelled', payment: { status: 'refunded', currency: 'JOD', amount: 100 } }] });
  assert.deepEqual([refunded.paid, refunded.quoted], [0, 0]);
});
