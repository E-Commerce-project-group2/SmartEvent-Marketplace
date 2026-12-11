/**
 * AI-EVT-04: the event's money, split into the five kinds the brief names. Pure TypeScript, no AI: every number comes from a saved record.
 * - paid: what was paid through the (mock) checkout for orders and rentals, and the recorded payment of a booking (decision 10:
 *   the actual amount, service plus any charged delivery fee), minus refunds;
 * - confirmed: bookings the provider confirmed that have no recorded payment yet, so still outstanding;
 * - quoted: accepted (awarded) RFQ quotations not yet turned into a booking. A quote and the booking made from it are matched on BOTH
 *   rfqId and acceptedQuoteId; once that booking exists the quote leaves the totals (the booking counts, then paid counts once) and is
 *   kept in `quoteHistory`;
 * - estimated: booking requests still pending (the provider may change the price).
 */
export interface PaymentLike {
  status: string;
  currency: string;
  amount: number;
  refunds?: { amount: number }[];
}

/** The amount actually paid: refunds subtracted, unpaid = 0, unknown currency = undefined. Shared with EventLinksService. */
export function paidAmount(payment: PaymentLike | null | undefined): number | undefined {
  if (!payment) return undefined;
  if (payment.status === 'refunded') return 0;
  if (!['paid', 'partially_refunded'].includes(payment.status)) return 0;
  if (payment.currency !== 'JOD' || !Number.isFinite(payment.amount)) return undefined;
  const refunded = (payment.refunds ?? []).reduce((total, refund) => total + refund.amount, 0);
  return Math.max(0, payment.amount - refunded);
}

export interface LedgerInput {
  budgetJod: number;
  orders: { label: string; status: string; payment?: PaymentLike | null }[];
  rentals: { label: string; status: string; payment?: PaymentLike | null }[];
  /** `payment`: the saved booking payment (decision 10). Once recorded, the booking counts under paid only, never also under confirmed. */
  bookings: { label: string; status: string; pricing?: { total: number; currency: string }; payment?: PaymentLike | null; rfqId?: string | null; acceptedQuoteId?: string | null }[];
  /** Awarded quotations: the accepted quote's lines. */
  acceptedQuotes: { label: string; currency: string; items: { subtotal: number }[]; deliveryFee?: number; rfqId?: string; quoteId?: string }[];
}

export interface LedgerLine { label: string; amount: number }

/** An accepted quote that is no longer counted because its linked booking is (or was). Shown as history, never added. */
export interface QuoteHistoryLine { label: string; amount: number; reason: 'booking-counted' | 'booking-closed' }

export interface BudgetLedger {
  budget: number;
  paid: number;
  confirmed: number;
  quoted: number;
  estimated: number;
  /** confirmed bookings with no recorded payment */
  outstanding: number;
  /** budget - paid - confirmed - quoted */
  remaining: number;
  /** remaining - estimated: what is left if every pending request is accepted at its current price */
  remainingIfAllAccepted: number;
  lines: Record<'paid' | 'confirmed' | 'quoted' | 'estimated', LedgerLine[]>;
  quoteHistory: QuoteHistoryLine[];
  /** records whose amount is not known (other currency, missing price): never counted as 0 silently */
  unknown: string[];
}

const fils = (n: number) => Math.round(n * 1000);
const jod = (f: number) => f / 1000;
const closed = (s: string) => ['cancelled', 'rejected'].includes(s);

export function buildBudgetLedger(input: LedgerInput): BudgetLedger {
  const lines: BudgetLedger['lines'] = { paid: [], confirmed: [], quoted: [], estimated: [] };
  const unknown: string[] = [];
  const quoteHistory: QuoteHistoryLine[] = [];
  const sums = { paid: 0, confirmed: 0, quoted: 0, estimated: 0 };
  const add = (kind: keyof typeof sums, label: string, amount: number) => {
    sums[kind] += fils(amount);
    lines[kind].push({ label, amount });
  };
  for (const t of [...input.orders, ...input.rentals]) {
    const amount = paidAmount(t.payment);
    if (amount === undefined) unknown.push(t.label);
    else if (amount > 0) add('paid', t.label, amount);
  }
  for (const b of input.bookings) {
    // a recorded payment is counted once, under paid, with the amount actually charged (delivery included, refunds subtracted)
    if (b.payment && ['paid', 'partially_refunded', 'refunded'].includes(b.payment.status)) {
      const amount = paidAmount(b.payment);
      if (amount === undefined) unknown.push(b.label);
      else if (amount > 0) add('paid', b.label, amount);
      continue;
    }
    if (closed(b.status)) continue;
    const price = b.pricing?.currency === 'JOD' && Number.isFinite(b.pricing.total) ? b.pricing.total : undefined;
    if (price === undefined) { unknown.push(b.label); continue; }
    if (['confirmed', 'completed'].includes(b.status)) add('confirmed', b.label, price);
    else add('estimated', b.label, price);
  }
  for (const q of input.acceptedQuotes) {
    const total = q.items.reduce((s, i) => s + (Number.isFinite(i.subtotal) ? fils(i.subtotal) : NaN), 0) + fils(q.deliveryFee ?? 0);
    if (q.currency !== 'JOD' || !Number.isFinite(total)) { unknown.push(q.label); continue; }
    // the booking made from this quote carries the same rfqId AND acceptedQuoteId; one id alone is never enough
    const booking = q.rfqId && q.quoteId ? input.bookings.find((b) => b.rfqId === q.rfqId && b.acceptedQuoteId === q.quoteId) : undefined;
    if (booking) {
      quoteHistory.push({ label: q.label, amount: jod(total), reason: closed(booking.status) && !booking.payment ? 'booking-closed' : 'booking-counted' });
      continue;
    }
    add('quoted', q.label, jod(total));
  }
  const budget = Number.isFinite(input.budgetJod) && input.budgetJod > 0 ? fils(input.budgetJod) : 0;
  const remaining = budget - sums.paid - sums.confirmed - sums.quoted;
  return {
    budget: jod(budget), paid: jod(sums.paid), confirmed: jod(sums.confirmed), quoted: jod(sums.quoted), estimated: jod(sums.estimated),
    outstanding: jod(sums.confirmed), remaining: jod(remaining), remainingIfAllAccepted: jod(remaining - sums.estimated), lines, quoteHistory, unknown,
  };
}
