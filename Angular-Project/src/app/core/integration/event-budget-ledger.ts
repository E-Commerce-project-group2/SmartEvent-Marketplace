/**
 * AI-EVT-04: the event's money, split into the kinds the brief names. Pure TypeScript, no AI: every number comes from a saved record.
 * - paid: what was paid through the (mock) checkout for orders and rentals, and the recorded payment of a booking (decision 10:
 *   the actual amount, service plus any charged delivery fee), minus refunds. A rental's refundable deposit is NOT spending (see deposit);
 * - confirmed: bookings and approved rentals that have no recorded payment yet, so still outstanding (committed);
 * - quoted: accepted (awarded) RFQ quotations not yet turned into an order, rental or booking. A quote and the transaction made from it
 *   are matched on BOTH rfqId and acceptedQuoteId. Once the transaction exists the quote leaves the totals (the transaction counts,
 *   then paid counts once) and is kept in `quoteHistory`;
 * - estimated: requests still pending (a booking, or a rental awaiting the supplier's approval);
 * - deposit.held: the refundable rental deposit while the supplier holds it. It is shown separately and never counts as spending.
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

export interface RentalPricingLike { total: number; currency: string; deposit?: number; depositStatus?: string | null }

const fils = (n: number) => Math.round(n * 1000);
const jod = (f: number) => f / 1000;
const closed = (s: string) => ['cancelled', 'rejected'].includes(s);
const hasPayment = (p?: PaymentLike | null) => !!p && ['paid', 'partially_refunded', 'refunded'].includes(p.status);

/**
 * What a paid rental really cost, and the deposit still held, in JOD. The saved payment includes the deposit, so
 * spent = payment - refunds - deposit still held. A deposit refund (saved in `refunds` at the return settlement) lowers the payment and the held
 * deposit by the same amount, so it never lowers spending a second time; a late fee or damage charge kept from the deposit stays in spent.
 * undefined = the amount is not known (other currency).
 */
export function rentalMoney(rental: { payment?: PaymentLike | null; pricing?: RentalPricingLike | null }): { spent: number; held: number } | undefined {
  const payment = rental.payment;
  if (!payment) return undefined;
  if (payment.status === 'refunded') return { spent: 0, held: 0 };
  if (!['paid', 'partially_refunded'].includes(payment.status)) return { spent: 0, held: 0 };
  const net = paidAmount(payment);
  if (net === undefined) return undefined;
  const deposit = rental.pricing?.depositStatus === 'held' && Number.isFinite(rental.pricing.deposit) ? Math.max(0, rental.pricing.deposit ?? 0) : 0;
  const held = Math.min(fils(deposit), fils(net));
  return { spent: jod(fils(net) - held), held: jod(held) };
}

type Linked = { rfqId?: string | null; acceptedQuoteId?: string | null };
export interface LedgerInput {
  budgetJod: number;
  orders: ({ label: string; status: string; payment?: PaymentLike | null } & Linked)[];
  /** `pricing`: the saved rental price (total includes the deposit) and the deposit status, used for an unpaid rental and the held deposit. */
  rentals: ({ label: string; status: string; payment?: PaymentLike | null; pricing?: RentalPricingLike | null } & Linked)[];
  /** `payment`: the saved booking payment (decision 10). Once recorded, the booking counts under paid only, never also under confirmed. */
  bookings: ({ label: string; status: string; pricing?: { total: number; currency: string }; payment?: PaymentLike | null } & Linked)[];
  /** Awarded quotations: the accepted quote's lines. `kind` (purchase, rental, service) says which kind of transaction covers a line; no kind = text-only, any linked transaction covers it. */
  acceptedQuotes: { label: string; currency: string; items: { subtotal: number; kind?: string }[]; deliveryFee?: number; rfqId?: string; quoteId?: string }[];
}

export interface LedgerLine { label: string; amount: number }

/** An accepted quote that is no longer counted (in whole or in part) because its linked order, rental or booking is (or was). Shown as history, never added. */
export interface QuoteHistoryLine {
  label: string;
  amount: number;
  reason: 'booking-counted' | 'booking-closed' | 'order-counted' | 'order-closed' | 'rental-counted' | 'rental-closed';
}

export interface BudgetLedger {
  budget: number;
  paid: number;
  confirmed: number;
  quoted: number;
  estimated: number;
  /** confirmed bookings and approved rentals with no recorded payment */
  outstanding: number;
  /** budget - paid - confirmed - quoted */
  remaining: number;
  /** remaining - estimated: what is left if every pending request is accepted at its current price */
  remainingIfAllAccepted: number;
  lines: Record<'paid' | 'confirmed' | 'quoted' | 'estimated', LedgerLine[]>;
  /** refundable rental deposits the supplier holds right now: not spending, not in remaining */
  deposit: { held: number; lines: LedgerLine[] };
  quoteHistory: QuoteHistoryLine[];
  /** records whose amount is not known (other currency, missing price): never counted as 0 silently */
  unknown: string[];
}

const COVERS: Record<string, 'order' | 'rental' | 'booking'> = { purchase: 'order', rental: 'rental', service: 'booking' };

export function buildBudgetLedger(input: LedgerInput): BudgetLedger {
  const lines: BudgetLedger['lines'] = { paid: [], confirmed: [], quoted: [], estimated: [] };
  const depositLines: LedgerLine[] = [];
  const unknown: string[] = [];
  const quoteHistory: QuoteHistoryLine[] = [];
  const sums = { paid: 0, confirmed: 0, quoted: 0, estimated: 0 };
  let heldFils = 0;
  const add = (kind: keyof typeof sums, label: string, amount: number) => {
    sums[kind] += fils(amount);
    lines[kind].push({ label, amount });
  };
  for (const o of input.orders) {
    const amount = paidAmount(o.payment);
    if (amount === undefined) unknown.push(o.label);
    else if (amount > 0) add('paid', o.label, amount);
  }
  for (const r of input.rentals) {
    if (hasPayment(r.payment)) {
      const money = rentalMoney(r);
      if (!money) { unknown.push(r.label); continue; }
      if (money.spent > 0) add('paid', r.label, money.spent);
      if (money.held > 0) { heldFils += fils(money.held); depositLines.push({ label: r.label, amount: money.held }); }
      continue;
    }
    if (closed(r.status)) continue;
    // not paid yet: pending while the supplier has not approved it, committed once approved. The deposit is separate, so it is left out.
    const p = r.pricing;
    if (!p || p.currency !== 'JOD' || !Number.isFinite(p.total)) { unknown.push(r.label); continue; }
    const deposit = Number.isFinite(p.deposit) ? Math.max(0, p.deposit ?? 0) : 0;
    const price = jod(fils(p.total) - fils(deposit));
    if (r.status === 'pending') add('estimated', r.label, price);
    else add('confirmed', r.label, price);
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
    // The order, rental or booking made from this quote carries the same rfqId AND acceptedQuoteId; one id alone is never enough.
    const same = (t: Linked) => !!q.rfqId && !!q.quoteId && t.rfqId === q.rfqId && t.acceptedQuoteId === q.quoteId;
    const links = [
      ...input.orders.filter(same).map((t) => ({ type: 'order' as const, closedUnpaid: closed(t.status) && !t.payment })),
      ...input.rentals.filter(same).map((t) => ({ type: 'rental' as const, closedUnpaid: closed(t.status) && !t.payment })),
      ...input.bookings.filter(same).map((t) => ({ type: 'booking' as const, closedUnpaid: closed(t.status) && !t.payment })),
    ];
    if (!links.length) { add('quoted', q.label, jod(total)); continue; }
    // Each kind of line is covered by its own kind of transaction. Any part that no transaction represents yet stays a commitment.
    // The delivery fee belongs to the kind of the first line (the order or rental that carries it).
    const kindOf = (item?: { kind?: string }) => item?.kind ?? 'any';
    const byKind = new Map<string, number>();
    q.items.forEach((i) => byKind.set(kindOf(i), (byKind.get(kindOf(i)) ?? 0) + fils(i.subtotal)));
    const feeKind = kindOf(q.items[0]);
    if (fils(q.deliveryFee ?? 0)) byKind.set(feeKind, (byKind.get(feeKind) ?? 0) + fils(q.deliveryFee ?? 0));
    let covered = 0;
    let open = 0;
    for (const [kind, amount] of byKind) {
      const isCovered = kind === 'any' || !(kind in COVERS) ? links.length > 0 : links.some((l) => l.type === COVERS[kind]);
      if (isCovered) covered += amount;
      else open += amount;
    }
    if (open > 0) add('quoted', q.label, jod(open));
    if (covered > 0 || open === 0) {
      const first = links[0];
      quoteHistory.push({ label: q.label, amount: jod(covered), reason: `${first.type}-${first.closedUnpaid ? 'closed' : 'counted'}` });
    }
  }
  const budget = Number.isFinite(input.budgetJod) && input.budgetJod > 0 ? fils(input.budgetJod) : 0;
  const remaining = budget - sums.paid - sums.confirmed - sums.quoted;
  return {
    budget: jod(budget), paid: jod(sums.paid), confirmed: jod(sums.confirmed), quoted: jod(sums.quoted), estimated: jod(sums.estimated),
    outstanding: jod(sums.confirmed), remaining: jod(remaining), remainingIfAllAccepted: jod(remaining - sums.estimated), lines,
    deposit: { held: jod(heldFils), lines: depositLines }, quoteHistory, unknown,
  };
}
