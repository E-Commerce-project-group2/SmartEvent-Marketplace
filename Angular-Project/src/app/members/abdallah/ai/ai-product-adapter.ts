import type { Product as AiProduct, Reservation as AiReservation } from '../../../core/ai/models/domain.models';
import type { Product } from '../../../core/models/product.model';

/**
 * Abdallah's adapter from the real catalog to the shapes the shared AI engine works with (core/ai/models/domain.models.ts).
 * The engine's own AiCatalogService reads another project's `products` with other field names, so the product pages feed the engine
 * from the real `ProductService`, `CategoryService` and `RentalService` through these pure functions. Nothing is invented: a value the
 * product does not have becomes 0 or an empty text, which the engine treats as "no data".
 */

const specsText = (p: Product): string => (p.specifications?.details ?? '').trim();

/** `category` is the real category id, so products compare only within the same real category. */
export function toAiProduct(p: Product): AiProduct {
  return {
    id: p.id,
    companyId: p.companyId,
    name: p.name,
    description: p.description,
    category: p.categoryId,
    image: p.images[0]?.url ?? '',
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
