import { AiError } from '../../../core/ai/models/ai.models';
import { arr, obj, oneOf, str } from '../../../core/ai/validators/schema';
import type { Category } from '../../../core/models/category.model';
import type { ProductDraft } from '../../../core/services/product-record';
import type { AiLike } from './ai-types';
import { makeSuggestion, MAX_DESCRIPTION, MAX_TAGS, normalizeTags } from './ai-suggestions';
import type { Suggestion, SuggestionField } from './ai-suggestions';

/**
 * AI-PROD-01, Seller Assistant. From a photo (vision model) or from facts the seller types (text model) it suggests the English and
 * Arabic name and description, one of the real product categories, and tags. It never suggests weight, sizes, stock, prices or
 * condition, and it must not invent facts: what it cannot know is listed for the seller to fill in. A description that mentions a
 * measurement the seller did not give is thrown away. Everything is shown for review; the seller clicks Use per suggestion.
 */
type CategoryNames = Pick<Category, 'id' | 'name' | 'nameAr'>;

export interface ListingRequest {
  /** A resized JPEG as base64, or none. The photo stays in the browser and goes only to the local vision model. */
  photoBase64?: string;
  /** Facts the seller typed (brand, size, material). Optional. */
  notes: string;
}

interface RawListing {
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  categoryId: string;
  tags: string[];
  visible: string[];
  unknown: string[];
}

const RULES = `You help a company in Jordan write a listing for event equipment (chairs, tables, lighting, stages, sound, screens, decoration).
Write the English fields in English and the Arabic fields in clear Arabic.
Describe ONLY what is visible in the photo or stated in the seller's notes. Never invent a brand, model, size, weight, power, material, quantity, price or condition.
Do not write any number with a unit (cm, kg, W, m) unless the seller's notes contain it.
"name": a short product name, 3 to 80 characters. "description": two to four plain sentences. "categoryId": one id from the list.
"tags": up to 8 short lower-case search words. "visible": features you can see in the photo (empty when there is no photo). "unknown": facts a buyer would want that you cannot know (size, material, brand, weight, quantity).`;

const MEASURE = /(\d+(?:\.\d+)?)\s?(?:cm|mm|m\b|kg|g\b|kw|w\b|watts?|inch|in\b|"|×|x\s?\d|سم|ملم|كغ|كجم|غرام|متر|واط)/gi;
const toAscii = (s: string): string => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const squash = (s: string): string => toAscii(s).toLowerCase().replace(/\s+/g, '');
const tidy = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Measurements in `text` that the seller never gave (not in `given`). Empty means the text invents none. */
export function inventedMeasurements(text: string, given: string): string[] {
  const allowed = squash(given);
  return [...toAscii(text).matchAll(MEASURE)].map((m) => m[0].replace(/\s+/g, '')).filter((m) => !allowed.includes(m.toLowerCase()));
}

export interface ListingResult {
  items: Suggestion[];
  facts: string[];
}

/** Turns the model's answer into reviewable suggestions. Anything unusable is left out and said so, never silently kept. */
export function listingSuggestions(raw: RawListing, draft: ProductDraft, categories: readonly CategoryNames[], given: string, hadPhoto: boolean): ListingResult {
  const items: Suggestion[] = [];
  const facts: string[] = [];
  const categoryName = (id: string): string => categories.find((c) => c.id === id)?.name ?? id;
  const same = (field: SuggestionField, value: string): boolean => tidy(draft[field as keyof ProductDraft]).toLowerCase() === value.toLowerCase();
  const left = (label: string, why: string): void => { facts.push(`The suggested ${label} was left out: ${why}`); };

  const text = (field: 'name' | 'nameAr' | 'description' | 'descriptionAr', value: unknown, min: number, max: number, label: string, checkMeasures: boolean): void => {
    const v = tidy(value);
    if (v.length < min || v.length > max) return left(label, `it must have ${min} to ${max} characters.`);
    if (checkMeasures) {
      const invented = inventedMeasurements(v, given);
      if (invented.length) return left(label, `it mentioned ${invented.join(', ')}, which you did not provide.`);
    }
    if (same(field, v)) return;
    items.push(makeSuggestion(draft, field, v, hadPhoto ? 'From the photo and your notes.' : 'From your notes.'));
  };
  text('name', raw.name, 3, 80, 'name', true);
  text('nameAr', raw.nameAr, 1, 80, 'Arabic name', true);
  text('description', raw.description, 10, MAX_DESCRIPTION, 'description', true);
  text('descriptionAr', raw.descriptionAr, 10, MAX_DESCRIPTION, 'Arabic description', true);

  const category = categories.find((c) => c.id === tidy(raw.categoryId));
  if (!category) left('category', 'it is not one of the categories on this platform.');
  else if (draft.categoryId !== category.id) {
    items.push(makeSuggestion(draft, 'categoryId', category.id, 'The closest of the platform categories.', `${category.name} · ${category.nameAr}`, categoryName));
  }
  const tags = normalizeTags(Array.isArray(raw.tags) ? raw.tags.map(tidy) : []);
  if (tags && tags !== normalizeTags(draft.tags)) items.push(makeSuggestion(draft, 'tags', tags, 'Search words taken from the description.'));

  const unknown = (Array.isArray(raw.unknown) ? raw.unknown : []).map(tidy).filter(Boolean).slice(0, 8);
  const seen = (Array.isArray(raw.visible) ? raw.visible : []).map(tidy).filter(Boolean).slice(0, 8);
  if (hadPhoto && seen.length) facts.push(`Seen in the photo: ${seen.join('; ')}.`);
  if (unknown.length) facts.push(`Please fill in yourself: ${unknown.join('; ')}.`);
  facts.push('Weight, sizes, stock, prices and condition are never suggested by AI. Enter them yourself.');
  return { items, facts };
}

/** Asks the shared engine for a listing draft. Throws the engine's AiError when the model is unavailable or answers badly. */
export async function suggestListing(
  ai: Pick<AiLike, 'structured' | 'vision' | 'security'>, request: ListingRequest, draft: ProductDraft, categories: readonly CategoryNames[], signal?: AbortSignal,
): Promise<ListingResult> {
  const notes = ai.security.clean(request.notes, 1000);
  const typedName = ai.security.clean(draft.name, 120);
  if (!request.photoBase64 && !notes && !typedName) throw new AiError('input', 'Add a photo, a few facts or a name first, so AI has something to work from.');
  if (!categories.length) throw new AiError('input', 'The categories could not be loaded.');

  const schema = obj({
    name: str(), nameAr: str(), description: str(), descriptionAr: str(), categoryId: oneOf(categories.map((c) => c.id)),
    tags: arr(str(), MAX_TAGS), visible: arr(str(), 8), unknown: arr(str(), 8),
  });
  const list = categories.map((c) => `${c.id}: ${c.name} / ${c.nameAr}`).join('\n');
  const task = `${RULES}\nCategories (id: English / Arabic):\n${list}\nName the seller typed: ${typedName || 'none'}\nSeller's notes: ${ai.security.untrusted('seller notes', notes || 'none')}`;
  const raw = request.photoBase64
    ? await ai.vision<RawListing>(task, [request.photoBase64], schema, signal)
    : await ai.structured<RawListing>({ system: RULES, user: task, schema, signal });
  return listingSuggestions(raw, draft, categories, `${notes} ${typedName}`, !!request.photoBase64);
}
