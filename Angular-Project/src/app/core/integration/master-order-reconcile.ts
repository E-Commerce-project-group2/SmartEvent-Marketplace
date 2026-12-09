/**
 * Admin check that a master order matches its child orders and rentals (same checkoutId).
 * The checkout writes master.total = subtotal + delivery fees, and every rental child's total also includes its deposit,
 * so the children must add up to master.total + master.deposit. A service booking paid later (decision 10) is added to the master
 * totals as an allocation (MasterOrderService.addAllocation), so a paid booking counts with its paid amount. A documented date
 * change on a rental after checkout (`checkoutChange`, the sum of its modifications) is taken out of that child's current total,
 * because the master keeps the amounts confirmed at checkout. Amounts are compared in fils (1/1000 JOD).
 */
export interface ChildTransaction {
  id: string;
  kind: string;
  label: string;
  status: string;
  total?: number;
  paymentStatus?: string;
  /** Price change recorded on the child after checkout (e.g. rental date changes); 0 or absent when none. */
  checkoutChange?: number;
}

export interface MasterTotals {
  currency: string;
  subtotal: number;
  discount: number;
  deliveryFees: number;
  deposit: number;
  total: number;
}

export type Reconciliation =
  | { state: 'match'; expected: number; children: number; requests: number }
  | { state: 'mismatch'; expected: number; children: number; difference: number; requests: number }
  | { state: 'unknown'; reason: string };

const fils = (n: number) => Math.round(n * 1000);

export function reconcileMaster(totals: MasterTotals | undefined, children: readonly ChildTransaction[]): Reconciliation {
  if (!totals || totals.currency !== 'JOD') return { state: 'unknown', reason: 'The master order has no JOD totals.' };
  // Unpaid service booking requests are listed, never added to the paid total. Paid bookings count (decision 10).
  const requests = children.filter((c) => c.kind === 'booking' && c.paymentStatus !== 'paid').length;
  const paid = children.filter((c) => !(c.kind === 'booking' && c.paymentStatus !== 'paid'));
  if (!paid.length) return { state: 'unknown', reason: 'No child orders or rentals were found for this checkout.' };
  const missing = paid.filter((c) => typeof c.total !== 'number' || !Number.isFinite(c.total));
  if (missing.length) return { state: 'unknown', reason: `No JOD total on ${missing.map((c) => c.label).join(', ')}.` };
  const expected = fils(totals.total) + fils(totals.deposit ?? 0);
  const sum = paid.reduce((s, c) => s + fils(c.total as number) - fils(Number.isFinite(c.checkoutChange) ? (c.checkoutChange as number) : 0), 0);
  if (sum === expected) return { state: 'match', expected: expected / 1000, children: sum / 1000, requests };
  return { state: 'mismatch', expected: expected / 1000, children: sum / 1000, difference: (sum - expected) / 1000, requests };
}

/**
 * R-06: the master-order totals of a direct single-rental checkout (`/rentals/checkout` → payment), built from the SAVED rental
 * pricing so they reconcile with the child exactly as a unified checkout does: total = subtotal + delivery fee, deposit kept apart
 * (the child's pricing.total includes it). Null when the rental has no JOD pricing (it is then shown as unknown, never as 0).
 */
export function rentalMasterTotals(pricing: { subtotal?: number; deliveryFee?: number; deposit?: number; currency?: string } | null | undefined): MasterTotals | null {
  if (!pricing || pricing.currency !== 'JOD') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const subtotal = n(pricing.subtotal);
  const deliveryFees = n(pricing.deliveryFee ?? 0);
  const deposit = n(pricing.deposit ?? 0);
  if ([subtotal, deliveryFees, deposit].some((v) => Number.isNaN(v))) return null;
  return { currency: 'JOD', subtotal, discount: 0, deliveryFees, deposit, total: (fils(subtotal) + fils(deliveryFees)) / 1000 };
}
