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
