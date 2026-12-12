/**
 * SP14 / Decision 10 (approved by Tariq, 2026-12-09): service bookings are paid through the platform's mock payment.
 *
 *   Request (pending) → Provider acceptance ('confirmed' by the provider; the slot is held for this customer)
 *   → Delivery quote if the provider sends materials (SP21 shipment) → Customer confirmation of the exact total
 *   → Mock payment → Confirmed (paid) booking → Execution → Completion → Review.
 *
 * Payments are mock only: no card data, no gateway. A booking created after this decision carries `paymentRequired: true`, and its
 * execution cannot start before it is paid; older bookings keep working as before. No hold expiry is applied: none was decided.
 */
export type ServicePaymentStage = 'requested' | 'awaiting_payment' | 'paid' | 'closed' | 'not_required';

export interface BookingPayment {
  provider: 'mock';
  method: string;
  status: 'paid';
  amount: number;
  serviceAmount: number;
  deliveryCharge: number;
  currency: 'JOD';
  transactionRef: string;
  paidAt: string;
  checkoutId: string;
}

export interface PayableBooking {
  id: string;
  customerId: string;
  status: string;
  pricing: { total: number; currency: string };
  paymentId: string | null;
  paymentRequired?: boolean;
  payment?: BookingPayment | null;
  checkoutId?: string | null;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function paymentStage(b: PayableBooking): ServicePaymentStage {
  if (b.payment || b.paymentId) return 'paid';
  if (['rejected', 'cancelled'].includes(b.status)) return 'closed';
  if (!b.paymentRequired) return 'not_required';
  if (b.status === 'pending') return 'requested';
  return b.status === 'confirmed' ? 'awaiting_payment' : 'closed';
}

/** Customer charge for the booking's delivery legs: 0 without a leg, null while any leg's fee is still pending (unknown is not zero). */
export function bookingDeliveryCharge(shipments: readonly Record<string, unknown>[]): number | null {
  let sum = 0;
  for (const s of shipments) {
    if (s['status'] === 'cancelled') continue;
    const payer = s['feePayer'] ?? 'customer';
    if (payer === 'supplier') continue;
    if (s['quoteStatus'] !== 'quoted' || typeof s['deliveryFee'] !== 'number' || !Number.isFinite(s['deliveryFee'])) return null;
    sum += s['deliveryFee'] as number;
  }
  return round3(sum);
}

export function amountDue(b: PayableBooking, deliveryCharge: number | null): number | null {
  if (deliveryCharge === null || !Number.isFinite(b.pricing?.total)) return null;
  return round3(b.pricing.total + deliveryCharge);
}

export function servicePaymentProblem(b: PayableBooking | null, customerId: string, deliveryCharge: number | null, confirmedTotal: number): string {
  if (!b || String(b.customerId) !== String(customerId)) return 'Booking not found for your account.';
  const stage = paymentStage(b);
  if (stage === 'paid') return 'This booking is already paid.';
  if (stage === 'requested') return 'The provider has not accepted this request yet.';
  if (stage !== 'awaiting_payment') return 'This booking cannot be paid.';
  if (b.pricing.currency !== 'JOD') return 'This booking cannot be paid.';
  const due = amountDue(b, deliveryCharge);
  if (due === null) return 'The delivery fee for this booking is not quoted yet. Pay after the provider confirms it.';
  if (Math.abs(due - confirmedTotal) > 0.0005) return 'The amount changed. Check the new total and confirm again.';
  return '';
}

export function buildBookingPayment(b: PayableBooking, method: string, deliveryCharge: number, paidAt: string): BookingPayment {
  const checkoutId = b.checkoutId || `svc-${b.id}`;
  return {
    provider: 'mock', method: method === 'card' ? 'card' : 'cash', status: 'paid',
    amount: round3(b.pricing.total + deliveryCharge), serviceAmount: round3(b.pricing.total), deliveryCharge: round3(deliveryCharge),
    currency: 'JOD', transactionRef: `MOCK-SVC-${b.id}`, paidAt, checkoutId,
  };
}

/** Execution can start for older bookings, or for new ones once they are paid. */
export function executionAllowed(b: PayableBooking): boolean {
  return !b.paymentRequired || paymentStage(b) === 'paid';
}

/** The allocation line kept on the master order so the payment is reconciled with the checkout (one per booking). */
export function bookingAllocation(bookingId: string, p: BookingPayment) {
  return { type: 'booking' as const, id: String(bookingId), amount: p.amount, transactionRef: p.transactionRef, at: p.paidAt };
}
