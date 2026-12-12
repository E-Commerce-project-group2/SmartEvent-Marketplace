import { catalogPhoto } from '../products/catalog-photo';
import { PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import type { Product as AiProduct, Reservation as AiReservation } from '../../../core/ai/models/domain.models';
import type { Product } from '../../../core/models/product.model';

/**
 * Abdallah's adapter from the real catalog to the shapes the shared AI engine works with (core/ai/models/domain.models.ts).
 * The engine's own AiCatalogService reads another project's `products` with other field names, so the product pages feed the engine
 * from the real `ProductService`, `CategoryService` and `RentalService` through these pure functions. Nothing is invented: a value the
 * product does not have becomes 0 or an empty text, which the engine treats as "no data".
 */

/** The engine's fixed product vocabulary (core/ai/models/domain.models.ts PRODUCT_CATEGORIES). */
export type AiCategory = AiProduct['category'];

const hasWord = (text: string, words: RegExp): boolean => words.test(text.toLowerCase());

/**
 * The engine's forms, tools and tests talk about a fixed set of nine product words (Chairs, Tables, Tents, Sound, Lighting, Screens,
 * Decoration, Stages, Other) and compare `product.category` with those words. The real catalog has seven numeric categories
 * (ids 8 to 14, docs/MOCKAPI-PRODUCTS-CATEGORIES.md), so passing the real id made every such comparison fail silently: the room scanner,
 * the shopping list, the listing draft peers and the offer comparison found nothing. This maps a real product to one engine word,
 * deterministically: a tent is a tent in any category; the furniture category splits into chairs and tables by name; the sound and
 * lighting category splits by name; the other real categories map to one word each. Anything it cannot place is `Other`.
 * It adds no data and changes no record. The real category id stays on the product (price advice and the Manage Products form use it).
 */
export function aiCategoryOf(p: Pick<Product, 'categoryId' | 'name' | 'tags'>): AiCategory {
  const given = (PRODUCT_CATEGORIES as readonly string[]).find((word) => word.toLowerCase() === String(p.categoryId).toLowerCase());
  if (given) return given as AiCategory; // a source that already uses the engine's own words (the engine's test fixtures do) is kept as it is
  const text = `${p.name} ${(p.tags ?? []).join(' ')}`;
  if (hasWord(text, /\b(tents?|marquees?|canop(y|ies)|gazebos?)\b/)) return 'Tents';
  switch (String(p.categoryId)) {
    case '8': // Furniture & Venue Setup Equipment
      if (hasWord(text, /\b(chairs?|seats?|sofas?|stools?|benche?s?)\b/)) return 'Chairs';
      if (hasWord(text, /\b(tables?|desks?)\b/)) return 'Tables';
      return 'Other';
    case '9': // Sound & Lighting Equipment
      if (hasWord(text, /\b(speakers?|microphones?|mics?|mixers?|audio|amplifiers?|pa)\b/)) return 'Sound';
      if (hasWord(text, /\b(lights?|lighting|spotlights?|lamps?|lasers?|leds?)\b/)) return 'Lighting';
      return 'Sound';
    case '10': return 'Screens'; // Screens & Display Devices
    case '11': return 'Stages'; // Stages, Platforms & Exhibition Equipment
    case '12': return 'Decoration'; // Decoration & Styling Equipment
    default: return 'Other'; // 13 Photography & Documentation, 14 Other, and any id this map does not know
  }
}

const specsText = (p: Product): string => (p.specifications?.details ?? '').trim();

/** `category` is the engine's own word for the product (see aiCategoryOf); the real category id stays on the real product. */
export function toAiProduct(p: Product): AiProduct {
  return {
    id: p.id,
    companyId: p.companyId,
    name: p.name,
    description: p.description,
    category: aiCategoryOf(p),
    image: catalogPhoto(p),
    offerType: p.offerType,
    salePrice: p.sale?.price ?? 0,
    rentPricePerDay: p.rental?.dailyPrice ?? 0,
    rentPricePerWeek: p.rental?.weeklyPrice ?? 0,
    quantity: p.stock.forSale,
    rentQuantity: p.stock.forRent,
    deposit: p.rental?.deposit ?? 0,
    deliveryFee: p.rental?.deliveryFee ?? 0,
    minDays: p.rental?.minDays,
    maxDays: p.rental?.maxDays,
    availability: p.availability ?? null,
    condition: p.condition,
    rating: p.rating?.avg ?? 0,
    reviewCount: p.rating?.count ?? 0,
    sustainability: '',
    rentalTerms: (p.rental?.terms ?? []).join(' '),
    specs: specsText(p),
  };
}

/** Products other buyers can see: published, active. These are the "comparable listings". */
export function publicProducts(products: readonly Product[]): Product[] {
  return products.filter((p) => p.status === 'published' && p.isActive !== false);
}

export interface RentalLike {
  id?: string;
  productId: string;
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
  delivery?: { deliveryDate?: string | null; returnDate?: string | null; actualReturnDate?: string | null } | null;
  createdAt?: string | null;
}

/** Keeps the delivery dates so the AI counts transit and inspection holds exactly like checkout (decision 28). */
export function toAiReservations(rentals: readonly RentalLike[]): AiReservation[] {
  return rentals.map((r) => ({
    productId: r.productId, quantity: r.quantity, start: r.period.startDate, end: r.period.endDate, status: r.status,
    ...(r.id === undefined ? {} : { id: r.id }),
    ...(r.createdAt ? { createdAt: r.createdAt } : {}),
    ...(r.delivery ? { deliveryDate: r.delivery.deliveryDate ?? null, returnDate: r.delivery.returnDate ?? null, actualReturnDate: r.delivery.actualReturnDate ?? null } : {}),
  }));
}
