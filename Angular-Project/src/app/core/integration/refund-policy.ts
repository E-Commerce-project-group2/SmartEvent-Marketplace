/**
 * O39 (cancellation and refund policy) and C40 (the customer's deposit statement).
 *
 * Nothing here decides a refund. The policy lines describe the rules the services already apply:
 *   - OrderService.cancelByCustomer / updateCompanyStatus and RentalService.cancelByCustomer / updateCompanyStatus
 *   - refundMockPayment (features/customer/cart/mock-refund.ts) and calculateReturnSettlement (rental-return-settlement.ts)
 * If one of those rules changes, change the line here too (the tests below pin the wording to the rule).
 * Early return follows decision 7 (approved by Tariq, 2026-12-09): earlyReturnRefund in rental-lifecycle.ts. All refunds are mock: no money moves.
 */

/** Hours before handover until which a customer may still cancel a rental online (RentalService.canCancelRental). */
export const RENTAL_FREE_CANCEL_HOURS = 72;

export const REFUND_POLICY: readonly { id: string; text: string }[] = [
  { id: 'order-placed', text: 'Orders: you can cancel an order yourself while the supplier has not confirmed it yet. The full mock payment is refunded.' },
  { id: 'order-company', text: 'Orders: after confirmation only the supplier can cancel. When the supplier cancels, the remaining mock payment is refunded.' },
  { id: 'order-delivered', text: 'Orders: delivered orders are not refunded online. Report a problem through a dispute.' },
  { id: 'rental-cancel', text: 'Rentals: you can cancel a pending or approved rental yourself until 72 hours before handover. The full mock payment is refunded.' },
  { id: 'rental-reject', text: 'Rentals: when the company rejects a rental request, the full mock payment is refunded.' },
  { id: 'rental-deposit', text: 'Deposit: held until the company inspects the returned equipment. Late fees (only when a daily late fee was recorded) and damage charges are taken from the deposit; the rest is refunded.' },
  { id: 'rental-balance', text: 'Deposit: if the late fee and damage are more than the deposit, the difference is shown as a balance due.' },
  { id: 'rental-early', text: "Early return: the supplier's policy accepted at checkout applies: no refund for unused days (the default), or unused days refunded at the rental's prices (delivery fees and deposit excluded)." },
  { id: 'mock', text: 'All payments and refunds are simulated. No real money is charged or returned.' },
];

export interface RefundSource {
  kind: 'order' | 'rental';
  id: string;
  label: string;
  status: string;
  payment?: { amount?: number; status?: string; provider?: string; refunds?: { amount?: number; reason?: string; at?: string }[] } | null;
}

export interface RefundRow {
  kind: 'order' | 'rental';
  id: string;
  label: string;
  amount: number;
  reason: string;
  at: string;
}

const money = (v: number) => Math.round(v * 1000) / 1000;

/** Every mock refund on the given orders and rentals, newest first. Invalid amounts are left out. */
export function refundLedger(sources: readonly RefundSource[]): RefundRow[] {
  const rows: RefundRow[] = [];
  for (const s of sources) {
    for (const r of s.payment?.refunds ?? []) {
      const amount = Number(r?.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      rows.push({ kind: s.kind, id: s.id, label: s.label, amount: money(amount), reason: String(r.reason ?? ''), at: String(r.at ?? '') });
    }
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

export function refundTotals(rows: readonly RefundRow[]): { orders: number; rentals: number; count: number } {
  return rows.reduce((t, r) => ({
    orders: money(t.orders + (r.kind === 'order' ? r.amount : 0)),
    rentals: money(t.rentals + (r.kind === 'rental' ? r.amount : 0)),
    count: t.count + 1,
  }), { orders: 0, rentals: 0, count: 0 });
}

/** The per-product terms that feed the deposit and late-fee rules. Early return is shown as stored but is not applied (decision 7). */
export function productRefundTerms(rental: { deposit?: number; lateFeePerDay?: number; earlyReturnPolicy?: string } | null | undefined) {
  if (!rental) return null;
  const deposit = Number(rental.deposit);
  const late = Number(rental.lateFeePerDay);
  return {
    deposit: Number.isFinite(deposit) && deposit > 0 ? money(deposit) : 0,
    lateFeePerDay: Number.isFinite(late) && late > 0 ? money(late) : 0,
    earlyReturnStored: rental.earlyReturnPolicy === 'prorated' ? 'prorated' : 'no_refund',
    earlyReturnApplied: 'no_refund' as const,
  };
}

export type DepositStage = 'none' | 'held' | 'refunded' | 'partly_refunded' | 'kept' | 'not_collected';

export interface DepositStatement {
  stage: DepositStage;
  deposit: number;
  lateDays: number;
  lateFee: number;
  damageCharge: number;
  deducted: number;
  refunded: number;
  balanceDue: number;
  /** The rental was returned with a deduction, or the deposit is still held long after the return: a dispute makes sense. */
  canDispute: boolean;
  /** Plain next step for the customer. */
  next: string;
}

export interface DepositRental {
  status: string;
  pricing?: { deposit?: number; depositStatus?: string | null } | null;
  payment?: { status?: string } | null;
  returnCheck?: { conditionAfter?: string; damageCharge?: number; settlement?: { lateDays?: number; lateFee?: number; damageCharge?: number; depositHeld?: number; depositDeducted?: number; depositRefund?: number; balanceDue?: number } } | null;
}

/** C40: what happened to the customer's deposit on one rental, only from what the company recorded. */
export function depositStatement(rental: DepositRental): DepositStatement {
  const deposit = Math.max(0, Number(rental.pricing?.deposit) || 0);
  const s = rental.returnCheck?.settlement;
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? money(Number(v)) : 0);
  const base = { deposit, lateDays: num(s?.lateDays), lateFee: num(s?.lateFee), damageCharge: num(s?.damageCharge ?? rental.returnCheck?.damageCharge), deducted: num(s?.depositDeducted), refunded: num(s?.depositRefund), balanceDue: num(s?.balanceDue) };
  if (deposit === 0) return { ...base, stage: 'none', canDispute: false, next: 'This rental has no deposit.' };
  const status = String(rental.pricing?.depositStatus ?? '');
  if (['cancelled', 'rejected'].includes(rental.status)) {
    return { ...base, stage: 'not_collected', canDispute: false, next: 'The rental did not go ahead, so the whole mock payment, deposit included, was refunded.' };
  }
  if (status === 'refunded') return { ...base, stage: 'refunded', canDispute: false, next: 'Your deposit was refunded in full after the inspection.' };
  if (status === 'partially_refunded') return { ...base, stage: 'partly_refunded', canDispute: true, next: 'Part of your deposit was kept for late fees or damage. If you disagree, open a dispute.' };
  if (status === 'forfeited') return { ...base, stage: 'kept', canDispute: true, next: 'Your deposit was kept for late fees or damage. If you disagree, open a dispute.' };
  if (['returned', 'completed'].includes(rental.status)) {
    return { ...base, stage: 'held', canDispute: true, next: 'The rental is returned but the deposit is still shown as held. Contact the company or open a dispute.' };
  }
  return { ...base, stage: 'held', canDispute: false, next: 'Your deposit is held until the company inspects the returned equipment.' };
}
