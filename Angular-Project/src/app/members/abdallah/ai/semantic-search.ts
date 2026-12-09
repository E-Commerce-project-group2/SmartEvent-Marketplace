import { obj, str } from '../../../core/ai/validators/schema';
import type { Category } from '../../../core/models/category.model';
import type { Product } from '../../../core/models/product.model';
import type { AiLike } from './ai-types';

/**
 * AI-PROD-05, Intelligent Search. Products are ranked by meaning with the shared engine's BGE-M3 embeddings (`rag.rank`), so
 * "كراسي للأعراس" finds a "Banquet Chair" and "something to put on a stage" finds a platform. A photo is first turned into a
 * description by the vision model, then matched the same way (images are never compared to images). The results are suggestions:
 * the normal search and filters stay as they are, and if AI is unavailable the page falls back to them.
 *
 * The cut-off is the engine's own for knowledge search (0.42). It is a starting value that must be checked against the real
 * models; see the README in this folder.
 */
export const MIN_MATCH = 0.42;
export const MAX_RESULTS = 60;
const MAX_QUERY = 300;

export interface MatchedProduct {
  product: Product;
  /** Cosine similarity, 0 to 1. */
  score: number;
  /** The same as a whole percent, for the card. */
  percent: number;
}

type CategoryNames = Pick<Category, 'id' | 'name' | 'nameAr'>;

/** What is compared with the question: names in both languages, category, descriptions, tags and the specifications line. Never prices or companies. */
export function productSearchText(p: Product, categories: readonly CategoryNames[]): string {
  const category = categories.find((c) => c.id === p.categoryId);
  return [p.name, p.nameAr, category?.name, category?.nameAr, p.description, p.descriptionAr, (p.tags ?? []).join(' '), p.specs?.brand && p.specs.brand !== 'Unspecified' ? p.specs.brand : '', p.specifications?.details]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join('. ');
}

/** Ranks `products` by meaning. An empty question or an empty list gives no matches (not an error). */
export async function searchByMeaning(
  ai: Pick<AiLike, 'security' | 'rag'>, query: string, products: readonly Product[], categories: readonly CategoryNames[], signal?: AbortSignal,
): Promise<MatchedProduct[]> {
  const question = ai.security.clean(query, MAX_QUERY);
  if (!question || !products.length) return [];
  const ranked = await ai.rag.rank(question, products, (p) => productSearchText(p, categories), signal);
  return ranked
    .filter((r) => r.score >= MIN_MATCH)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map((r) => ({ product: r.item, score: r.score, percent: Math.round(r.score * 100) }));
}

export interface PhotoSearch {
  /** What the vision model saw, shown to the shopper so they can judge the match. */
  seen: string;
  matches: MatchedProduct[];
}

/** The photo (already resized, as base64) becomes a short description, which is matched by meaning. The photo is not stored. */
export async function searchByPhoto(
  ai: Pick<AiLike, 'security' | 'rag' | 'vision'>, imageBase64: string, products: readonly Product[], categories: readonly CategoryNames[], signal?: AbortSignal,
): Promise<PhotoSearch> {
  const seen = await ai.vision<{ description: string }>(
    'Describe the main item in the photo in English: what it is, material, colour and style. Describe only what is visible.',
    [imageBase64], obj({ description: str() }), signal,
  );
  const description = ai.security.clean(seen.description, MAX_QUERY);
  return { seen: description, matches: description ? await searchByMeaning(ai, description, products, categories, signal) : [] };
}

/** Keeps the order of `matches` and drops products that are not in `allowed` (the filters the shopper has set). */
export function keepAllowed(matches: readonly MatchedProduct[], allowed: readonly Product[]): MatchedProduct[] {
  const ids = new Set(allowed.map((p) => p.id));
  return matches.filter((m) => ids.has(m.product.id));
}

