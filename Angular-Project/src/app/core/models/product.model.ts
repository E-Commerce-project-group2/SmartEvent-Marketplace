/**
 * Products contract from the original Smart Event Platform Map (nested fields), plus the flat fields the live
 * products resource also returns (checked against all 35 records on 2026-12-09; see docs/MOCKAPI-PRODUCTS-CATEGORIES.md). Flat and nested prices always agree:
 * salePrice = sale.price, dailyRentalPrice = rental.dailyPrice, weeklyRentalPrice = rental.weeklyPrice.
 */
export type ProductOfferType = 'sale' | 'rent' | 'both';
export type ProductStatus = 'draft' | 'pending' | 'published' | 'suspended' | 'archived';
export type ProductCondition = 'new' | 'like_new' | 'good' | 'fair';

export interface Product {
  id: string;
  companyId: string;
  categoryId: string;
  name: string; // English; the Arabic name is nameAr
  description: string;
  images: { url: string; alt: string }[];
  offerType: ProductOfferType;
  sale: { price: number; currency: 'JOD' } | null;
  rental: {
    dailyPrice: number;
    weeklyPrice: number | null;
    minDays: number;
    maxDays: number;
    deposit: number;
    deliveryFee: number;
    lateFeePerDay: number;
    earlyReturnPolicy: 'no_refund' | 'prorated';
    terms: string[];
  } | null;
  stock: { forSale: number; forRent: number };
  condition: ProductCondition;
  conditionNote: string;
  specs: {
    brand: string;
    material: string;
    color: string;
    /** Size of ONE unit. `depth` is the length (front to back). 0 means not entered. */
    dimensions: { width: number; depth: number; height: number; unit: 'cm' };
    /** PROD-11: weight of ONE unit. Optional: records saved before PROD-11 have none. See core/services/cargo.ts. */
    weight?: { value: number; unit: 'kg' } | null;
  };
  tags: string[];
  location: { city: string };
  rating: { avg: number; count: number };
  status: ProductStatus;
  /** PROD-10: when the company archived the product (ISO 8601). Empty while it is not archived. */
  archivedAt?: string | null;
  createdAt: string; // ISO 8601
  updatedAt: string;

  // ---- flat fields returned by the live API ----
  nameAr: string;
  slug: string;
  descriptionAr: string;
  avatar: unknown[]; // always empty today, images are in `images`
  specifications: { details: string }; // one readable line, for example "steel; 45 × 48 × 92 cm"
  salePrice: number | null;
  dailyRentalPrice: number | null;
  weeklyRentalPrice: number | null;
  currency: 'JOD';
  rentalTerms: string | null;
  /** Units owned: stock.forSale + stock.forRent. Units already taken stay out of availableQuantity. */
  quantity: number;
  availableQuantity: number;
  isAvailable: boolean;
  isActive: boolean;
  reviewCount: number;
}
