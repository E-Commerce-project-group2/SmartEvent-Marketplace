import { hasUnits } from './offer-stock';
import type { Product, ProductCondition, ProductOfferType } from '../models/product.model';

export type ProductSort = 'newest' | 'name' | 'price-low' | 'price-high' | 'rating' | 'popular';

/** Filters use the existing Product fields. A price range matches either applicable sale or daily rental price. */
export interface ProductSearchQuery {
  text?: string;
  categoryId?: string;
  companyId?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  offerType?: ProductOfferType | '';
  location?: string;
  condition?: ProductCondition | '';
  minRating?: number;
  /** Only products with units available. */
  inStockOnly?: boolean;
  /** Only products with no units available right now (the same hasUnits rule, inverted). */
  outOfStockOnly?: boolean;
  sort?: ProductSort;
}

export function priceRangeError(min: number | null, max: number | null): string {
  if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0))) return 'Enter prices of 0 or more.';
  if (min !== null && max !== null && min > max) return 'Minimum price cannot be higher than maximum price.';
  return '';
}

export function filterProducts(products: readonly Product[], query: ProductSearchQuery = {}): Product[] {
  const text = query.text?.trim().toLocaleLowerCase() ?? '';
  const location = query.location?.trim().toLocaleLowerCase() ?? '';
  const stockMode = query.offerType === 'sale' || query.offerType === 'rent' ? query.offerType : '';
  const prices = (product: Product): number[] => {
    const sale = query.offerType === 'rent' ? null : product.sale?.price;
    const rent = query.offerType === 'sale' ? null : product.rental?.dailyPrice;
    return [sale, rent].filter((price): price is number => price != null);
  };

  return products.filter((product) => {
    if (product.status !== 'published' || product.isActive === false) return false;
    if (query.categoryId && product.categoryId !== query.categoryId) return false;
    if (query.companyId && product.companyId !== query.companyId) return false;
    if (query.condition && product.condition !== query.condition) return false;
    if (query.inStockOnly && !hasUnits(product, stockMode)) return false;
    if (query.outOfStockOnly && hasUnits(product, stockMode)) return false;
    if (query.minRating && (product.rating?.avg ?? 0) < query.minRating) return false;
    if (query.offerType === 'sale' && !product.sale) return false;
    if (query.offerType === 'rent' && !product.rental) return false;
    if (query.offerType === 'both' && (!product.sale || !product.rental)) return false;
    if (location && !(product.location?.city ?? '').toLocaleLowerCase().includes(location)) return false;
    if (text && ![
      product.name, product.nameAr, product.description, product.descriptionAr,
      product.specifications?.details, product.specs?.brand, ...(product.tags ?? []),
    ].join(' ').toLocaleLowerCase().includes(text)) return false;
    if (query.minPrice != null || query.maxPrice != null) {
      if (!prices(product).some((price) =>
        (query.minPrice == null || price >= query.minPrice) &&
        (query.maxPrice == null || price <= query.maxPrice))) return false;
    }
    return true;
  }).sort((a, b) => {
    if (query.sort === 'popular') return b.rating.count - a.rating.count || b.rating.avg - a.rating.avg || a.name.localeCompare(b.name);
    if (query.sort === 'name') return a.name.localeCompare(b.name);
    if (query.sort === 'rating') return b.rating.avg - a.rating.avg || b.rating.count - a.rating.count || a.name.localeCompare(b.name);
    if (query.sort === 'price-low' || query.sort === 'price-high') {
      const left = Math.min(...prices(a));
      const right = Math.min(...prices(b));
      if (left === right) return a.name.localeCompare(b.name);
      if (left === Infinity) return 1;
      if (right === Infinity) return -1;
      return query.sort === 'price-low' ? left - right : right - left;
    }
    // Default order: in-stock products first (the same hasUnits rule the availability filter and the card's badge use),
    // each group newest first by its real createdAt (never the id, which is only a creation order by coincidence).
    const aIn = hasUnits(a, stockMode) ? 0 : 1;
    const bIn = hasUnits(b, stockMode) ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || a.name.localeCompare(b.name);
  });
}

/** Only products of approved companies are public. `approvedCompanyIds` comes from CompanyService.listPublic(). */
export function ofApprovedCompanies(products: readonly Product[], approvedCompanyIds: ReadonlySet<string>): Product[] {
  return products.filter((product) => approvedCompanyIds.has(product.companyId));
}
