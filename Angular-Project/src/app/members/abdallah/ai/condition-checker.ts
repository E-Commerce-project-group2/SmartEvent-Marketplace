import { AiError } from '../../../core/ai/models/ai.models';
import { arr, obj, oneOf, str } from '../../../core/ai/validators/schema';
import type { ProductCondition } from '../../../core/models/product.model';
import type { ProductDraft } from '../../../core/services/product-record';
import type { AiLike } from './ai-types';
import { makeSuggestion, MAX_NOTE } from './ai-suggestions';
import type { Suggestion } from './ai-suggestions';

/**
 * AI-PROD-03, Condition Checker. The vision model looks at up to 4 photos and reports only VISIBLE damage, each finding with where it
 * is and what is seen. A finding with no location or no evidence is dropped. The seller then ticks the findings that are real defects;
 * only those go into the suggested `conditionNote`, and the suggested `condition` grade follows what the seller confirmed. AI can
 * never suggest "new" (a photo cannot prove it) and never "damaged" (a damaged unit leaves stock instead). This is not a safety
 * inspection: hidden, electrical and structural faults cannot be seen. The existing `condition` and `conditionNote` fields are used;
 * nothing is added to the product.
 */
export const MAX_PHOTOS = 4;

export type Overall = 'no visible damage' | 'minor wear' | 'visible damage' | 'cannot judge';
export type Severity = 'low' | 'medium' | 'high';

export interface Finding {
  issue: string;
  where: string;
  evidence: string;
  severity: Severity;
}

interface RawReport {
  overall: Overall;
  findings: Finding[];
  cannotJudge: string[];
}

export interface ConditionReview {
  overall: Overall;
  findings: Finding[];
  cannotJudge: string[];
  /** How many findings the model gave without a location or evidence; they are not shown. */
  dropped: number;
}

const TASK = (item: string): string =>
  `Look for visible damage or wear on this event equipment: ${item}. Report only what you can SEE in the photos: scratches, dents, rust, tears, stains, cracks, missing or loose parts.
For each finding give "issue", "where" (which part of the item), "evidence" (what exactly is visible) and "severity" (low, medium or high). An empty list is a valid answer.
Never guess hidden, electrical or structural faults, age, safety or value. Put what cannot be judged from these photos in "cannotJudge".`;

const tidy = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Keeps only findings that say where and show evidence, without repeats. */
export function cleanReport(raw: RawReport): ConditionReview {
  const seen = new Set<string>();
  const findings: Finding[] = [];
  let dropped = 0;
  for (const f of Array.isArray(raw.findings) ? raw.findings : []) {
    const finding = { issue: tidy(f.issue), where: tidy(f.where), evidence: tidy(f.evidence), severity: f.severity };
    const key = `${finding.issue}|${finding.where}`.toLowerCase();
    if (!finding.issue || !finding.where || !finding.evidence || !['low', 'medium', 'high'].includes(finding.severity)) { dropped++; continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push(finding);
  }
  return { overall: raw.overall, findings: findings.slice(0, 8), cannotJudge: (Array.isArray(raw.cannotJudge) ? raw.cannotJudge : []).map(tidy).filter(Boolean).slice(0, 6), dropped };
}

export async function checkCondition(ai: Pick<AiLike, 'vision' | 'security'>, photos: readonly string[], item: string, signal?: AbortSignal): Promise<ConditionReview> {
  const name = ai.security.clean(item, 120);
  if (!photos.length) throw new AiError('input', 'Choose at least one photo of the item.');
  if (photos.length > MAX_PHOTOS) throw new AiError('input', `Use at most ${MAX_PHOTOS} photos.`);
  if (!name) throw new AiError('input', 'Enter the product name first, so AI knows what it is looking at.');
  const schema = obj({
    overall: oneOf(['no visible damage', 'minor wear', 'visible damage', 'cannot judge']),
    findings: arr(obj({ issue: str(), where: str(), evidence: str(), severity: oneOf(['low', 'medium', 'high']) }), 8),
    cannotJudge: arr(str(), 6),
  });
  return cleanReport(await ai.vision<RawReport>(TASK(name), [...photos], schema, signal));
}

/**
 * The grade that follows what the seller confirmed: none confirmed gives like_new at best, only low-severity findings give good,
 * any medium or high one gives fair. Never new, never damaged. Null when the photos could not be judged.
 */
export function gradeFor(review: ConditionReview, confirmed: ReadonlySet<number>): ProductCondition | null {
  if (review.overall === 'cannot judge') return null;
  const picked = review.findings.filter((_, i) => confirmed.has(i));
  if (picked.some((f) => f.severity !== 'low')) return 'fair';
  return picked.length ? 'good' : 'like_new';
}

/** The note for `conditionNote`: only confirmed findings, marked as checked with AI help and confirmed by the seller. At most 500 characters. */
export function buildNote(review: ConditionReview, confirmed: ReadonlySet<number>): string {
  const picked = review.findings.filter((_, i) => confirmed.has(i));
  const head = 'Checked from photos with AI help and confirmed by the seller.';
  if (!picked.length) return `${head} No defects confirmed.`;
  const parts = picked.map((f) => `${f.issue} (${f.where})`);
  let note = `${head} Defects: ${parts.join('; ')}.`;
  for (let keep = parts.length - 1; note.length > MAX_NOTE && keep > 0; keep--) {
    note = `${head} Defects: ${parts.slice(0, keep).join('; ')}; and ${parts.length - keep} more.`;
  }
  return note.slice(0, MAX_NOTE);
}

/**
 * The suggestions for the form. With findings, nothing is offered until the seller has gone through them (`reviewed`); with none,
 * the suggestion is offered at once. Either way each one is applied only when the seller clicks Use.
 */
export function conditionSuggestions(draft: ProductDraft, review: ConditionReview, confirmed: ReadonlySet<number>, reviewed: boolean): { items: Suggestion[]; facts: string[] } {
  const facts: string[] = [];
  if (review.dropped) facts.push(`${review.dropped} finding(s) were left out because they gave no location or evidence.`);
  facts.push('This is not a safety inspection or a certificate. Hidden, electrical and structural faults cannot be seen in photos.');
  const grade = gradeFor(review, confirmed);
  if (grade === null) {
    facts.push('The photos could not be judged, so no condition is suggested. Take clearer photos from more sides.');
    return { items: [], facts };
  }
  if (review.findings.length && !reviewed) return { items: [], facts };
  const items = [
    makeSuggestion(draft, 'condition', grade, grade === 'like_new' ? 'No defect confirmed. A photo cannot show that an item is new, so this is the best grade AI offers.' : 'Follows the defects you confirmed.', gradeLabel(grade)),
    makeSuggestion(draft, 'conditionNote', buildNote(review, confirmed), 'Only the defects you confirmed, marked as AI-assisted.'),
  ];
  return { items, facts };
}

const gradeLabel = (grade: ProductCondition): string => ({ new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair' })[grade];
