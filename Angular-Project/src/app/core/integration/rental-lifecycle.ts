import { rentalCost, rentalDateError, rentalDays } from '../../features/customer/rentals/rental-estimate';
import type { RentalTerms } from '../../features/customer/rentals/rental-estimate';

/**
 * Decision 7 (early return) and O32 (date changes on an active rental). Approved by Tariq on 2026-12-09; no team or instructor
 * approval is recorded here.
 *
 * Early return follows the supplier's policy that the customer saw before checkout, saved on the rental as `pricing.terms`.
 *   - 'no_refund' (the default, and what a rental without a saved snapshot gets): nothing is refunded for unused days.
 *   - 'prorated': the customer is refunded the rental subtotal paid minus what the days actually used cost at the SAME saved prices
 *     (daily and weekly, through rentalCost). Delivery fees and the deposit are not part of it; the deposit has its own settlement.
 * Date changes: no fee or penalty is added (none is approved). The difference between the new and the old subtotal, at the saved
 * prices, is charged or refunded in mock money after the customer confirmed the exact amount shown.
 */
export type EarlyReturnPolicy = 'no_refund' | 'prorated';

export interface RentalTermsSnapshot {
  earlyReturnPolicy: EarlyReturnPolicy;
  dailyPrice: number;
  weeklyPrice: number | null;
  minDays: number;
  maxDays: number;
  /** When the customer accepted them (the payment time). */
  acceptedAt: string;
}

const money = (v: number) => Math.round(v * 1000) / 1000;
export const EARLY_RETURN_REASON = 'Early return refund';
export const DATE_CHANGE_REASON = 'Rental dates changed';

/** The terms saved on the rental at checkout. Anything other than 'prorated' is stored as the default 'no_refund'. */
export function termsSnapshot(terms: { dailyPrice: number; weeklyPrice?: number | null; minDays: number; maxDays: number; earlyReturnPolicy?: string } , acceptedAt: string): RentalTermsSnapshot {
  return {
    earlyReturnPolicy: terms.earlyReturnPolicy === 'prorated' ? 'prorated' : 'no_refund',
    dailyPrice: money(Number(terms.dailyPrice) || 0),
    weeklyPrice: terms.weeklyPrice ? money(Number(terms.weeklyPrice)) : null,
    minDays: Number(terms.minDays) || 1,
    maxDays: Number(terms.maxDays) || 1,
    acceptedAt,
  };
}

/** The text the customer sees before paying, for the policy that will be saved. */
export function earlyReturnText(policy: string | undefined | null): string {
  return policy === 'prorated'
    ? 'Early return: unused days are refunded at the prices of this rental (delivery fees and deposit excluded).'
    : 'Early return: no refund for unused rental days.';
}

export interface LifecycleRental {
  id: string;
  status: string;
  quantity: number;
  period: { startDate: string; endDate: string };
  pricing?: { subtotal?: number; terms?: Partial<RentalTermsSnapshot> | null; [k: string]: unknown } | null;
  payment?: { refunds?: { amount?: number; reason?: string; refId?: string }[] } | null;
}

const asTerms = (s: Partial<RentalTermsSnapshot>): RentalTerms => ({
  dailyPrice: Number(s.dailyPrice) || 0, weeklyPrice: s.weeklyPrice ? Number(s.weeklyPrice) : null,
  minDays: Number(s.minDays) || 1, maxDays: Number(s.maxDays) || 1, deliveryFee: 0, deposit: 0, terms: [],
});

export interface EarlyReturnResult {
  policy: EarlyReturnPolicy;
  unusedDays: number;
  refund: number;
  /** Why there is no refund ('' when there is one). */
  reason: string;
}

/** Decision 7: the deterministic early-return refund for a return on `actualReturnDate` (YYYY-MM-DD). */
export function earlyReturnRefund(rental: LifecycleRental, actualReturnDate: string): EarlyReturnResult {
  const snap = rental.pricing?.terms;
  const policy: EarlyReturnPolicy = snap?.earlyReturnPolicy === 'prorated' ? 'prorated' : 'no_refund';
  const total = rentalDays(rental.period.startDate, rental.period.endDate);
  const used = Math.max(0, rentalDays(rental.period.startDate, actualReturnDate));
  const unusedDays = Number.isInteger(total) && Number.isInteger(used) ? Math.max(0, total - used) : 0;
  const none = (reason: string): EarlyReturnResult => ({ policy, unusedDays, refund: 0, reason });
  if (!unusedDays) return none('Returned on or after the end date.');
  if (policy !== 'prorated') return none(snap ? 'The supplier policy accepted at checkout gives no refund for unused days.' : 'No early-return policy was saved with this rental, so the default applies: no refund.');
  if ((rental.payment?.refunds ?? []).some((r) => r.reason === EARLY_RETURN_REASON)) return none('The early-return refund was already made.');
  const paid = Number(rental.pricing?.subtotal);
  if (!Number.isFinite(paid) || paid <= 0 || !snap?.dailyPrice) return none('The rental price was not saved, so the refund cannot be calculated.');
  const usedCost = used === 0 ? 0 : rentalCost(asTerms(snap), used, rental.quantity, false).subtotal;
  return { policy, unusedDays, refund: money(Math.max(0, Math.min(paid, paid - usedCost))), reason: '' };
}

export interface DateChangeCheck {
  problem: string;
  newSubtotal: number;
  /** Positive: extra mock charge. Negative: mock refund. */
  difference: number;
  days: number;
}

/**
 * O32: can this rental move to `start`–`end`? Before handover (pending/approved) both dates may change; once delivered only a later
 * end date is allowed (shortening is an early return, handled at the return). `freeUnits` is what the shared availability rule
 * (rental-estimate.availableQuantity, without this rental) gives for the new period. Prices are the saved ones, else `current`.
 */
export function checkDateChange(rental: LifecycleRental, start: string, end: string, current: RentalTerms | null, freeUnits: number, today: string): DateChangeCheck {
  const fail = (problem: string): DateChangeCheck => ({ problem, newSubtotal: 0, difference: 0, days: 0 });
  const terms = rental.pricing?.terms?.dailyPrice ? asTerms(rental.pricing.terms) : current;
  if (!terms) return fail('This equipment is unavailable for a date change.');
  const before = ['pending', 'approved'].includes(rental.status);
  if (!before && rental.status !== 'delivered') return fail('The dates of this rental can no longer be changed.');
  if (!before && start !== rental.period.startDate) return fail('The equipment was handed over, so only the end date can change.');
  if (!before && end <= rental.period.endDate) return fail('To return early, return the equipment; the early-return policy then applies.');
  if (start === rental.period.startDate && end === rental.period.endDate) return fail('Choose different dates.');
  const dateProblem = before ? rentalDateError(terms, start, end) : (end <= today ? 'The new end date must be after today.' : '');
  if (dateProblem) return fail(dateProblem);
  const days = rentalDays(start, end);
  if (!before && (days < terms.minDays || days > terms.maxDays)) return fail(`Choose a rental period between ${terms.minDays} and ${terms.maxDays} days.`);
  if (freeUnits < rental.quantity) return fail('The full rental quantity is unavailable for those dates.');
  const newSubtotal = rentalCost(terms, days, rental.quantity, false).subtotal;
  const oldSubtotal = Number(rental.pricing?.subtotal) || 0;
  return { problem: '', newSubtotal, difference: money(newSubtotal - oldSubtotal), days };
}
