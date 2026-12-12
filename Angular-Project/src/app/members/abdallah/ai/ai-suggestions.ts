import type { ProductCondition } from '../../../core/models/product.model';
import { MAX_PRICE, validateDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { AiError } from '../../../core/ai/models/ai.models';
import { translateText } from '../../../core/i18n/i18n';
import type { Lang } from '../../../core/i18n/i18n';

/**
 * Suggestions from the AI are only ever shown. A suggestion changes the product form only when the seller clicks "Use" on that
 * one suggestion, and the form's normal validation still decides whether it can be saved. Nothing here writes to MockAPI.
 *
 * The fields below are the only ones AI may suggest. Weight, sizes, stock, offer type, status and photos are never suggested:
 * the engine must not invent product information (the seller enters those).
 */
export const SUGGESTION_FIELDS = ['name', 'nameAr', 'description', 'descriptionAr', 'categoryId', 'tags', 'dailyPrice', 'weeklyPrice', 'salePrice', 'condition', 'conditionNote'] as const;
export type SuggestionField = (typeof SUGGESTION_FIELDS)[number];

export const CONDITIONS: readonly ProductCondition[] = ['new', 'like_new', 'good', 'fair'];
export const MAX_NOTE = 500;
export const MAX_TAGS = 8;
export const MAX_DESCRIPTION = 2000;

export interface Suggestion {
  id: string;
  field: SuggestionField;
  label: string;
  /** What goes into the form field if the seller clicks Use. */
  value: string | number;
  /** The same value in words for the review list (a category name instead of its id). */
  display: string;
  /** What the form field holds now, empty when it is empty. */
  current: string;
  /** One line on where the suggestion comes from. */
  why: string;
}

const LABELS: Record<SuggestionField, string> = {
  name: 'Name', nameAr: 'Arabic name', description: 'Description', descriptionAr: 'Arabic description', categoryId: 'Category', tags: 'Tags',
  dailyPrice: 'Daily rental price (JOD)', weeklyPrice: 'Weekly rental price (JOD)', salePrice: 'Sale price (JOD)', condition: 'Condition', conditionNote: 'Condition note',
};
export const labelOf = (field: SuggestionField): string => LABELS[field];

/** The text the form field holds now. */
export function currentText(draft: ProductDraft, field: SuggestionField, categoryName: (id: string) => string = (id) => id): string {
  switch (field) {
    case 'categoryId': return draft.categoryId ? categoryName(draft.categoryId) : '';
    case 'dailyPrice': return draft.dailyPrice == null ? '' : String(draft.dailyPrice);
    case 'weeklyPrice': return draft.weeklyPrice == null ? '' : String(draft.weeklyPrice);
    case 'salePrice': return draft.salePrice == null ? '' : String(draft.salePrice);
    case 'condition': return draft.condition;
    default: return String(draft[field] ?? '').trim();
  }
}

export function makeSuggestion(draft: ProductDraft, field: SuggestionField, value: string | number, why: string, display?: string, categoryName?: (id: string) => string): Suggestion {
  return { id: `${field}`, field, label: LABELS[field], value, display: display ?? String(value), current: currentText(draft, field, categoryName), why };
}

/** "a, B ,a" -> "a, b": lower case, unique, at most 8 tags of at most 30 characters. */
export function normalizeTags(raw: string | readonly string[]): string {
  const items = (typeof raw === 'string' ? raw.split(',') : [...raw]).map((tag) => tag.trim().toLowerCase()).filter((tag) => tag && tag.length <= 30);
  return [...new Set(items)].slice(0, MAX_TAGS).join(', ');
}

const ERROR_KEY: Partial<Record<SuggestionField, string>> = {
  name: 'name', nameAr: 'nameAr', description: 'description', categoryId: 'categoryId', dailyPrice: 'dailyPrice', weeklyPrice: 'weeklyPrice', salePrice: 'salePrice',
};

export interface ApplyResult {
  draft: ProductDraft;
  /** Empty when the suggestion was applied. Otherwise the reason, and `draft` is the unchanged draft. */
  error: string;
}

/**
 * The form draft after the seller clicks Use. The draft is copied, never changed in place. The suggestion is refused (with the
 * reason) when it would break the product rules, so an AI answer can never put an invalid value in the form.
 */
export function applySuggestion(draft: ProductDraft, s: Suggestion, categoryIds: readonly string[]): ApplyResult {
  const refuse = (error: string): ApplyResult => ({ draft, error });
  if (!(SUGGESTION_FIELDS as readonly string[]).includes(s.field)) return refuse('AI cannot suggest this field.');
  const next: ProductDraft = { ...draft };
  const text = String(s.value).trim();
  switch (s.field) {
    case 'categoryId':
      if (!categoryIds.includes(text)) return refuse('That category does not exist.');
      next.categoryId = text;
      break;
    case 'dailyPrice':
    case 'weeklyPrice':
      if (draft.offerType === 'sale') return refuse('This product is for sale only. Change the offer type to add a rental price.');
      next[s.field] = Number(s.value);
      break;
    case 'salePrice':
      if (draft.offerType === 'rent') return refuse('This product is for rent only. Change the offer type to add a sale price.');
      next.salePrice = Number(s.value);
      break;
    case 'condition':
      if (!(CONDITIONS as readonly string[]).includes(text)) return refuse('That is not a condition this platform uses.');
      next.condition = text as ProductCondition;
      break;
    case 'conditionNote':
      if (text.length > MAX_NOTE) return refuse(`The note is longer than ${MAX_NOTE} characters.`);
      next.conditionNote = text;
      break;
    case 'tags':
      next.tags = normalizeTags(text);
      if (!next.tags) return refuse('There are no usable tags.');
      break;
    case 'descriptionAr':
      if (text.length > MAX_DESCRIPTION) return refuse(`The Arabic description is longer than ${MAX_DESCRIPTION} characters.`);
      next.descriptionAr = text;
      break;
    default:
      next[s.field] = text;
  }
  if ((s.field === 'dailyPrice' || s.field === 'weeklyPrice' || s.field === 'salePrice') && !(Number(s.value) > 0 && Number(s.value) <= MAX_PRICE)) {
    return refuse(`A price must be above 0 and up to ${MAX_PRICE}.`);
  }
  const key = ERROR_KEY[s.field];
  const problems = key ? validateDraft(next) : {};
  if (key && problems[key]) return refuse(problems[key]);
  return { draft: next, error: '' };
}

/** A user-facing message for anything an AI call can throw. Cancelled calls are silent (empty message).
 *
 * User-safe text, never the server's own words: {@link AiError}'s `'failed'` code carries the raw HTTP status and response
 * body of a mid-call crash (a stack trace, a CUDA error, an internal exception message), which must never reach the page. The
 * other codes ('unavailable', 'timeout', 'invalid-output', 'input') are already hand-written, user-safe sentences from this
 * module or `core/ai`, so they pass through unchanged. */
const GENERIC_FAILURE = 'AI could not finish. You can still fill in the form yourself.';

export function aiErrorMessage(error: unknown): string {
  if (error instanceof AiError) {
    if (error.code === 'cancelled') return '';
    if (error.code === 'failed') {
      // eslint-disable-next-line no-console -- developer diagnostics only; never shown to the user
      console.error('[AI] request failed:', error.message);
      return GENERIC_FAILURE;
    }
    return error.message;
  }
  return GENERIC_FAILURE;
}

/** {@link aiErrorMessage} plus the shared "showing the normal search" tail, both translated for `lang` up front: the `| tr`
 * pipe only matches a dictionary sentence exactly, so a sentence built by concatenation (as every caller here does) would
 * never match and would silently stay in English. Composing and translating the two pieces here, before they are joined,
 * keeps the Arabic fallback working. */
export function aiSearchFailureNotice(error: unknown, lang: Lang): string {
  const diagnosis = translateText(lang, aiErrorMessage(error));
  const tail = translateText(lang, 'Showing the normal search instead.');
  return diagnosis ? `${diagnosis} ${tail}` : tail;
}

/** What one AI panel on the form is doing. Plain state the template reads; it holds no AI logic. */
export class SuggestionPanel {
  busy = false;
  status = '';
  error = '';
  notice = '';
  /** The evidence behind the suggestions, one line each. */
  facts: string[] = [];
  /** The real records the suggestions were compared with (for example the comparable listings of a price). */
  rows: string[] = [];
  items: Suggestion[] = [];
  /** Why the panel is switched off, from the availability check. Empty when AI is usable. */
  unavailable = '';
  readonly applied = new Set<string>();
  readonly refused = new Map<string, string>();
  private abort: AbortController | null = null;

  /** Runs one AI job. The previous job is cancelled; an error leaves the panel usable and the form untouched. */
  async run(job: (signal: AbortSignal, status: (message: string) => void) => Promise<{ items: Suggestion[]; notice?: string; facts?: string[]; rows?: string[] }>): Promise<void> {
    this.cancel();
    const abort = new AbortController();
    this.abort = abort;
    this.busy = true;
    this.error = '';
    this.notice = '';
    this.facts = [];
    this.rows = [];
    this.items = [];
    this.applied.clear();
    this.refused.clear();
    try {
      const result = await job(abort.signal, (message) => { this.status = message; });
      if (abort.signal.aborted) return;
      this.items = result.items;
      this.notice = result.notice ?? '';
      this.facts = result.facts ?? [];
      this.rows = result.rows ?? [];
    } catch (error) {
      if (!abort.signal.aborted) this.error = aiErrorMessage(error);
    } finally {
      if (this.abort === abort) { this.busy = false; this.status = ''; this.abort = null; }
    }
  }

  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    this.busy = false;
    this.status = '';
  }

  clear(): void {
    this.cancel();
    this.items = [];
    this.facts = [];
    this.rows = [];
    this.error = '';
    this.notice = '';
    this.applied.clear();
    this.refused.clear();
  }
}
