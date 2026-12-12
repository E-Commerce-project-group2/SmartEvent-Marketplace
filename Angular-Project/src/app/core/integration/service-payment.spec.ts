import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { amountDue, bookingAllocation, bookingDeliveryCharge, buildBookingPayment, executionAllowed, paymentStage, servicePaymentProblem } from './service-payment';
import type { PayableBooking } from './service-payment';

const b = (o: Partial<PayableBooking> = {}): PayableBooking => ({ id: 'b1', customerId: 'c1', status: 'confirmed', pricing: { total: 120, currency: 'JOD' }, paymentId: null, paymentRequired: true, ...o });

test('SP14-1: request → provider acceptance → payment; older bookings are not blocked', () => {
  assert.equal(paymentStage(b({ status: 'pending' })), 'requested');
  assert.equal(paymentStage(b()), 'awaiting_payment');
  assert.equal(paymentStage(b({ paymentId: 'MOCK-SVC-b1' })), 'paid');
  assert.equal(paymentStage(b({ status: 'rejected' })), 'closed');
  assert.equal(paymentStage(b({ paymentRequired: undefined })), 'not_required');
  assert.equal(executionAllowed(b()), false, 'a new booking is paid before execution');
  assert.equal(executionAllowed(b({ paymentRequired: undefined })), true, 'bookings made before the decision keep working');
});

test('SP14-2: the delivery quote is part of the total; a pending quote blocks payment, a supplier-paid leg costs the customer 0', () => {
  assert.equal(bookingDeliveryCharge([]), 0);
  assert.equal(bookingDeliveryCharge([{ quoteStatus: 'quoted', deliveryFee: 7.5, feePayer: 'customer' }, { quoteStatus: 'quoted', deliveryFee: 4, feePayer: 'supplier' }]), 7.5);
  assert.equal(bookingDeliveryCharge([{ quoteStatus: 'quoted', deliveryFee: 3, feePayer: null }]), 3, 'default payer is the customer');
  assert.equal(bookingDeliveryCharge([{ quoteStatus: 'pending', deliveryFee: null }]), null);
  assert.equal(bookingDeliveryCharge([
    { sourceType: 'booking', legType: 'delivery', quoteStatus: 'quoted', deliveryFee: 8, feePayer: 'customer' },
    { sourceType: 'booking', legType: 'return', quoteStatus: 'quoted', deliveryFee: 8, feePayer: 'supplier' },
  ]), 8, 'service return collection is paid by the service provider and excluded from customer checkout');
  assert.equal(bookingDeliveryCharge([
    { sourceType: 'booking', legType: 'delivery', quoteStatus: 'quoted', deliveryFee: 8, feePayer: 'customer' },
    { sourceType: 'booking', legType: 'return', quoteStatus: 'pending', deliveryFee: null, feePayer: 'supplier' },
  ]), 8, 'an unknown supplier-paid return fee does not block the customer payment');
  assert.equal(amountDue(b(), null), null);
  assert.match(servicePaymentProblem(b(), 'c1', null, 120), /not quoted yet/);
});

test('SP14-3: only the owner pays the exact confirmed amount once', () => {
  assert.match(servicePaymentProblem(b(), 'other', 0, 120), /not found/);
  assert.match(servicePaymentProblem(b({ status: 'pending' }), 'c1', 0, 120), /not accepted/);
  assert.match(servicePaymentProblem(b(), 'c1', 5, 120), /amount changed/);
  assert.equal(servicePaymentProblem(b(), 'c1', 5, 125), '');
  assert.match(servicePaymentProblem(b({ paymentId: 'x' }), 'c1', 0, 120), /already paid/);
});

test('SP14-4: the mock payment links to the checkout and the master order allocation', () => {
  const p = buildBookingPayment(b({ checkoutId: 'chk-123' }), 'card', 5, '2026-12-09T10:00:00Z');
  assert.deepEqual([p.provider, p.amount, p.serviceAmount, p.deliveryCharge, p.checkoutId, p.transactionRef], ['mock', 125, 120, 5, 'chk-123', 'MOCK-SVC-b1']);
  assert.equal(buildBookingPayment(b(), 'cash', 0, 'x').checkoutId, 'svc-b1', 'a booking outside an equipment checkout gets its own');
  assert.deepEqual(bookingAllocation('b1', p), { type: 'booking', id: 'b1', amount: 125, transactionRef: 'MOCK-SVC-b1', at: '2026-12-09T10:00:00Z' });
  assert.doesNotMatch(JSON.stringify(p), /4242|cvv|number/i, 'no card data');
});

test('SP14-5: the provider cannot start execution of an unpaid booking (BookingService)', () => {
  const src = readFileSync('src/app/core/services/booking.service.ts', 'utf8');
  assert.match(src, /if \(!executionAllowed\(current\)\) throw/);
  assert.match(src, /paymentRequired: true/);
});
