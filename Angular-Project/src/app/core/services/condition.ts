/**
 * INV-06 (preparation): one vocabulary for the condition of equipment, as plain functions.
 *
 * Today three spellings meet: products use `new | like_new | good | fair`; Manage Rentals records the condition on return as
 * `Like new | Good | Fair | Damaged`; and live rentals contain both (`like_new`, `Damaged`). This file reads any of them and gives one
 * grade back, so the before and after of a rental can be compared. It changes no data and adds no field.
 */
export type ConditionGrade = 'new' | 'like_new' | 'good' | 'fair' | 'damaged';

/** Best to worst. */
export const CONDITION_GRADES: readonly ConditionGrade[] = ['new', 'like_new', 'good', 'fair', 'damaged'];

const LABELS: Record<ConditionGrade, string> = { new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair', damaged: 'Damaged' };

/** Reads `like_new`, `Like new`, `like-new` or `DAMAGED` alike. Anything else, including empty, is `null`: nothing is guessed. */
export function normalizeCondition(raw: string | null | undefined): ConditionGrade | null {
  const key = (raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (CONDITION_GRADES as readonly string[]).includes(key) ? (key as ConditionGrade) : null;
}

export function conditionLabel(grade: ConditionGrade | null): string {
  return grade ? LABELS[grade] : 'Not recorded';
}

export type ConditionChange = 'same' | 'worse' | 'better' | 'unknown';

/** How the condition on return compares with the condition at hand-over. `unknown` when either is missing or not understood. */
export function conditionChange(before: string | null | undefined, after: string | null | undefined): ConditionChange {
  const a = normalizeCondition(before);
  const b = normalizeCondition(after);
  if (!a || !b) return 'unknown';
  const diff = CONDITION_GRADES.indexOf(b) - CONDITION_GRADES.indexOf(a);
  return diff === 0 ? 'same' : diff > 0 ? 'worse' : 'better';
}

/** The part of a rental this file reads (RentalRecord has it). Kept structural so core does not import a feature. */
export interface ReturnedRentalLike {
  id: string;
  productId: string;
  status: string;
  delivery?: { actualReturnDate?: string | null } | null;
  returnCheck?: { conditionAfter?: string } | null;
}

/** A returned rental older than this no longer suggests anything: the unit may have been repaired since. */
export const RETURN_WINDOW_DAYS = 30;

export interface ConditionSuggestion {
  rentalId: string;
  returnedOn: string;
  /** What the listing says now. */
  current: ConditionGrade;
  /** What the company recorded on return, as written (can be `damaged`). */
  found: ConditionGrade;
  /** What the listing would be set to: `found`, but never `damaged` (a product cannot be damaged; that unit leaves stock instead). */
  proposed: ConditionGrade;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * INV-06 step 4: after a return that left the equipment in worse shape than the listing says, offer to update the listing, so
 * the next customer sees the truth. Only the latest return in the last 30 days counts, and only when the proposed condition is
 * strictly worse than the current one; once the company accepts, the suggestion goes away by itself. Nothing is written here.
 * `today` is a date such as 2026-12-09. Returns null when there is nothing to suggest or the facts are missing (nothing is guessed).
 */
export function conditionSuggestion(
  product: { id: string; condition: string },
  rentals: readonly ReturnedRentalLike[],
  today: string,
): ConditionSuggestion | null {
  const current = normalizeCondition(product.condition);
  const now = Date.parse(today.slice(0, 10));
  if (!current || !Number.isFinite(now)) return null;
  let latest: { rental: ReturnedRentalLike; on: string } | null = null;
  for (const rental of rentals) {
    const on = (rental.delivery?.actualReturnDate ?? '').slice(0, 10);
    if (rental.productId !== product.id || rental.status !== 'returned' || !on) continue;
    const age = (now - Date.parse(on)) / DAY_MS;
    if (!Number.isFinite(age) || age < 0 || age > RETURN_WINDOW_DAYS) continue;
    if (!latest || on > latest.on) latest = { rental, on };
  }
  const found = normalizeCondition(latest?.rental.returnCheck?.conditionAfter);
  if (!latest || !found) return null;
  const proposed: ConditionGrade = found === 'damaged' ? 'fair' : found;
  if (conditionChange(current, proposed) !== 'worse') return null;
  return { rentalId: latest.rental.id, returnedOn: latest.on, current, found, proposed };
}
