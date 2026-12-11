import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { environment } from '../../../environments/environment';
import { routeDanaApiUrl } from './dana-mock-api';
import { Injector } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { BookingService } from '../../core/services/booking.service';
import { OrderShipmentService } from '../../features/customer/cart/order-shipment.service';
import { MasterOrderService } from '../../features/customer/cart/master-order.service';
import { bookingDraftFromQuote } from '../../core/integration/quote-fulfillment';
import type { BookingRecord } from '../../core/models/booking.model';
import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import type { ServiceRecord } from '../../core/models/service.model';
import type { MockApiService } from '../../core/data/mock-api.service';
import { DANA_MOCK_API } from './dana-mock-api';

test('routes Dana service and booking resources to Dana’s MockAPI, not the default project', () => {
  assert.equal(
    routeDanaApiUrl(`${environment.mockApi.baseUrl}/api/v1/services`),
    'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/services',
  );
  assert.equal(
    routeDanaApiUrl(`${environment.mockApi.baseUrl}/api/v1/bookings`),
    'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/bookings',
  );
});

test('accepted quote delivery fee stays in the booking total and retry creates one booking and one payment', async () => {
  const quote: SupplierQuote = {
    id: 'quote-17-v1', rfqId: 'rfq-17', companyId: 'provider-4', version: 1, currency: 'JOD',
    items: [{ itemId: 'photo-service', name: 'Photography', offeredQuantity: 1, unit: 'service', unitPrice: 50, subtotal: 50, kind: 'service', serviceId: 'service-4', packageId: null }],
    fulfillment: { serviceId: 'service-4', packageId: null, eventType: 'Wedding', schedule: { date: '2027-01-15', startTime: '18:00', endTime: '21:00' }, guests: 50, location: { address: 'Rainbow Street', city: 'Amman' } },
    deliveryFee: 10, terms: 'Agreed terms', revisionRequest: null, createdAt: '2026-12-11T10:00:00.000Z', validUntil: '2026-12-20T10:00:00.000Z',
  };
  const request: QuoteRequest = { id: 'rfq-17', eventId: 'event-8', customerId: 'customer-2', supplierIds: ['provider-4'], items: [], status: 'awarded', acceptedQuoteId: quote.id, createdAt: quote.createdAt, expiresAt: quote.validUntil, quotes: [quote] };
  const service = { id: 'service-4', companyId: 'provider-4', serviceType: 'photography', name: 'Photography', status: 'published', packages: [] } as unknown as ServiceRecord;
  const draft = bookingDraftFromQuote(request, quote, service);
  assert.deepEqual([draft.eventId, draft.rfqId, draft.acceptedQuoteId], ['event-8', 'rfq-17', quote.id]);
  assert.deepEqual(draft.pricing, { base: 50, extras: [{ name: 'Delivery', price: 10 }], total: 60, currency: 'JOD' });
  assert.equal(draft.status, 'pending');

  const database = new Map<string, BookingRecord>();
  let nextId = 0;
  let creates = 0;
  let updates = 0;
  const allocations = new Map<string, unknown>();
  const api = {
    list: async () => [...database.values()],
    get: async (_resource: string, id: string) => database.get(id) ?? null,
    create: async (_resource: string, body: Omit<BookingRecord, 'id'>) => {
      creates += 1;
      const row = { ...body, id: String(++nextId), bookingNumber: `BKG-2027-${nextId}`, createdAt: quote.createdAt } as BookingRecord;
      database.set(row.id, row);
      return row;
    },
    update: async (_resource: string, id: string, body: BookingRecord) => {
      updates += 1;
      database.set(id, body);
      return body;
    },
  };
  const injector = Injector.create({ providers: [
    { provide: DANA_MOCK_API, useValue: api as unknown as MockApiService },
    { provide: AuthService, useValue: { user: () => ({ id: 'customer-2', role: 'customer' }) } },
    { provide: OrderShipmentService, useValue: {} },
    { provide: MasterOrderService, useValue: { addAllocation: async (_checkoutId: string, _customerId: string, allocation: { id: string }) => { allocations.set(allocation.id, allocation); } } },
    BookingService,
  ] });
  const bookings = injector.get(BookingService);
  try {
    const [first, retry] = await Promise.all([
      bookings.createFromAcceptedQuote(draft),
      bookings.createFromAcceptedQuote(draft),
    ]);
    assert.equal(first.id, retry.id);
    assert.equal(creates, 1);
    assert.equal(first.status, 'pending');
    await assert.rejects(bookings.payByCustomer(first.id, 'customer-2', 'card', 10, 60), /not accepted/);
    assert.equal(updates, 0, 'pending booking cannot be paid');

    database.set(first.id, { ...first, status: 'confirmed' });
    await assert.rejects(bookings.payByCustomer(first.id, 'customer-2', 'paypal', 10, 60), /reference is missing/);
    await assert.rejects(bookings.payByCustomer(first.id, 'customer-2', 'paypal', 10, 59, 'PAYPAL-stale'), /amount changed/);
    assert.equal(updates, 0, 'a missing capture reference or stale total is not saved');
    const paid = await bookings.payByCustomer(first.id, 'customer-2', 'paypal', 10, 60, 'PAYPAL-capture-60');
    const paymentRetry = await bookings.payByCustomer(first.id, 'customer-2', 'paypal', 10, 60, 'PAYPAL-capture-60');
    assert.deepEqual([paid.payment?.amount, paid.payment?.serviceAmount, paid.payment?.deliveryCharge, paid.payment?.currency], [60, 50, 10, 'JOD']);
    assert.deepEqual([paid.payment?.provider, paid.payment?.method, paid.payment?.transactionRef], ['mock', 'paypal', 'PAYPAL-capture-60']);
    assert.equal(paymentRetry.payment?.transactionRef, paid.payment?.transactionRef);
    assert.equal(updates, 1, 'retry returns the saved payment without another write');
    assert.equal(allocations.size, 1, 'the budget allocation is saved once for the booking');

    const noQuoteFee: BookingRecord = {
      ...first, id: 'booking-no-quote-fee', status: 'confirmed', paymentId: null, payment: null,
      pricing: { base: 50, extras: [], total: 50, currency: 'JOD' },
    };
    database.set(noQuoteFee.id, noQuoteFee);
    const noFeePayment = await bookings.payByCustomer(noQuoteFee.id, 'customer-2', 'card', 5, 55);
    assert.deepEqual([noFeePayment.payment?.amount, noFeePayment.payment?.serviceAmount, noFeePayment.payment?.deliveryCharge], [55, 50, 5]);
    assert.equal(allocations.size, 2, 'the second booking has its own budget allocation');
  } finally {
    injector.destroy();
  }
});
