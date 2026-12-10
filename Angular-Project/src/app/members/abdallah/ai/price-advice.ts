import type { Product as AiProduct } from '../../../core/ai/models/domain.models';
import { median, money, priceEvidence, today } from '../../../core/ai/utils/maths';
import type { Product, ProductOfferType } from '../../../core/models/product.model';
import type { ProductDraft } from '../../../core/services/product-record';
import { publicProducts, toAiProduct, toAiReservations } from './ai-product-adapter';
import type { RentalLike } from './ai-product-adapter';
import { makeSuggestion } from './ai-suggestions';
import type { Suggestion } from './ai-suggestions';

/**
 * AI-PROD-04, Dynamic Pricing. The numbers are calculated from the real catalog and rentals, never by a language model (the shared
 * engine's own rule: prices are calculated in TypeScript). The daily price comes from the engine's `priceEvidence`: the median daily
 * price of at least 3 comparable listings in the same real category, adjusted 8% by the utilisation of the last 90 days. The weekly
 * price keeps the median weekly discount of the comparables, and the sale price is the median sale price. With fewer than 3 comparables
 * there is no suggestion: nothing is made up.
 */
export const MIN_COMPARABLES = 3;

export interface PriceAdviceInput {
  /** The product being edited; null for a new product (it has no rental history). */
  productId: string | null;
  categoryId: string;
  offerType: ProductOfferType;
  /** What the form holds now. Used for the weekly price when no daily suggestion exists, and for utilisation. */
  currentDaily: number | null;
  stockForRent: number;
  catalog: readonly Product[];
  rentals: readonly RentalLike[];
  now?: string;
}

/** A real listing the advice was compared with, as it is in the store now. A price the listing does not have is null. */
export interface Comparable {
  id: string;
  name: string;
  daily: number | null;
  weekly: number | null;
  sale: number | null;
}

export interface PriceAdvice {
  /** The listings of the same category the advice is based on (O07/O11: a price suggestion must cite real comparables). */
  comparables: Comparable[];
  daily: number | null;
  weekly: number | null;
  sale: number | null;
  /** The evidence in words, line by line, for the review list. */
  facts: string[];
}

const peersOf = (input: PriceAdviceInput): Product[] =>
  publicProducts(input.catalog).filter((p) => p.id !== input.productId && p.categoryId === input.categoryId);

export function priceAdvice(input: PriceAdviceInput): PriceAdvice {
  const peers = peersOf(input);
  const advice: PriceAdvice = { comparables: [], daily: null, weekly: null, sale: null, facts: [] };
  // only the listings that carry a price for what is being priced are comparable
  advice.comparables = peers
    .filter((p) => (input.offerType !== 'sale' && (p.rental?.dailyPrice ?? 0) > 0) || (input.offerType !== 'rent' && (p.sale?.price ?? 0) > 0))
    .map((p) => ({ id: p.id, name: p.name, daily: p.rental?.dailyPrice ?? null, weekly: p.rental?.weeklyPrice ?? null, sale: p.sale?.price ?? null }));
  const rents = input.offerType !== 'sale';
  const sells = input.offerType !== 'rent';

  if (rents) {
    // the comparables are the listings of the same REAL category, so the engine compares them as one group: they share the real id here
    const aiPeers = peers.map((p) => ({ ...toAiProduct(p), category: input.categoryId }));
    const mine: AiProduct = {
      id: input.productId ?? '', companyId: '', name: '', description: '', category: input.categoryId, image: '', offerType: input.offerType, salePrice: 0,
      rentPricePerDay: input.currentDaily ?? 0, rentPricePerWeek: 0, quantity: 0, rentQuantity: input.stockForRent, deposit: 0, deliveryFee: 0, condition: '',
      rating: 0, reviewCount: 0, sustainability: '', rentalTerms: '', specs: '',
    };
    const history = input.productId ? toAiReservations(input.rentals.filter((r) => r.productId === input.productId)) : [];
    const evidence = priceEvidence(mine, [mine, ...aiPeers], history, input.now ?? today());
    advice.daily = evidence.suggestion;
    advice.facts.push(...evidence.reasons);

    // weekly: keep the typical weekly discount of the comparables (weekly price / seven days at the daily price)
    const ratios = peers.filter((p) => (p.rental?.dailyPrice ?? 0) > 0 && (p.rental?.weeklyPrice ?? 0) > 0)
      .map((p) => (p.rental!.weeklyPrice as number) / (p.rental!.dailyPrice * 7));
    const daily = advice.daily ?? input.currentDaily;
    const ratio = ratios.length >= MIN_COMPARABLES ? median(ratios) : null;
    if (daily && ratio !== null && ratio < 1) {
      advice.weekly = money(daily * 7 * ratio);
      advice.facts.push(`Weekly price: ${ratios.length} comparable listings charge about ${Math.round(ratio * 100)}% of seven days at the daily price.`);
    } else if (daily) {
      advice.facts.push(ratios.length >= MIN_COMPARABLES ? 'Comparable listings give no weekly discount, so no weekly price is suggested.' : `No weekly price suggested: ${ratios.length} of ${MIN_COMPARABLES} comparable listings have one.`);
    }
  }

  if (sells) {
    const prices = peers.map((p) => p.sale?.price ?? 0).filter((n) => n > 0);
    const mid = prices.length >= MIN_COMPARABLES ? median(prices) : null;
    if (mid !== null) {
      advice.sale = money(mid);
      advice.facts.push(`Sale price: the median of ${prices.length} comparable listings is ${advice.sale} JOD. There is no sales history to adjust it.`);
    } else {
      advice.facts.push(`No sale price suggested: ${prices.length} of ${MIN_COMPARABLES} comparable listings are for sale.`);
    }
  }
  return advice;
}

/** "Banquet Chair: 2.5 JOD/day, 13.75 JOD/week, 32 JOD to buy", for the review list. At most `limit` listings, the rest counted. */
export function comparableRows(advice: Pick<PriceAdvice, 'comparables'>, limit = 8): string[] {
  const line = (c: Comparable): string => `${c.name}: ${[c.daily ? `${c.daily} JOD/day` : '', c.weekly ? `${c.weekly} JOD/week` : '', c.sale ? `${c.sale} JOD to buy` : ''].filter(Boolean).join(', ')}`;
  const rows = advice.comparables.slice(0, limit).map(line);
  if (advice.comparables.length > limit) rows.push(`and ${advice.comparables.length - limit} more`);
  return rows;
}

/** The suggestions for the review list. Each one is applied only when the seller clicks Use. */
export function priceSuggestions(draft: ProductDraft, advice: PriceAdvice): Suggestion[] {
  const items: Suggestion[] = [];
  if (advice.daily !== null) items.push(makeSuggestion(draft, 'dailyPrice', advice.daily, 'Median daily price of comparable listings, adjusted by how much this item was rented.', `${advice.daily} JOD per day`));
  if (advice.weekly !== null) items.push(makeSuggestion(draft, 'weeklyPrice', advice.weekly, 'The weekly discount comparable listings give.', `${advice.weekly} JOD per week`));
  if (advice.sale !== null) items.push(makeSuggestion(draft, 'salePrice', advice.sale, 'Median sale price of comparable listings.', `${advice.sale} JOD`));
  return items;
}
