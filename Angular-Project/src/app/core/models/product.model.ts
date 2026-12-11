/**
 * Products contract from the original Smart Event Platform Map (nested fields), plus the flat fields the live
 * products resource also returns (checked against all 35 records on 2026-12-09; see docs/MOCKAPI-PRODUCTS-CATEGORIES.md). Flat and nested prices always agree:
 * salePrice = sale.price, dailyRentalPrice = rental.dailyPrice, weeklyRentalPrice = rental.weeklyPrice.
 */
export type ProductOfferType = 'sale' | 'rent' | 'both';
export type ProductStatus = 'draft' | 'pending' | 'published' | 'suspended' | 'archived';
export type ProductCondition = 'new' | 'like_new' | 'good' | 'fair';

/** PROD-01 (decision 28): when the equipment can be rented. Optional; a product without it is rentable on any day stock allows. See core/services/availability-periods.ts. */
export interface AvailabilityPeriods {
  /** First and last day (YYYY-MM-DD, inclusive) the equipment is offered for rent. Null means no limit on that side. */
  from: string | null;
  to: string | null;
  /** Days the company keeps the equipment back (inclusive). */
  blocked: { from: string; to: string; reason: string }[];
  /** Decision 28: preparation days the company keeps before each outbound trip and after each return (0–30). Absent = 0. */
  bufferDays?: number;
}

/** O19: one line of the append-only stock history. See core/services/stock-adjustments.ts. */
export interface StockAdjustment {
  at: string;
  byUserId: string;
  pool: 'sale' | 'rent';
  from: number;
  to: number;
  reason: string;
  requestId: string;
  source: 'count' | 'order' | 'rental' | 'form';
}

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
  /** PROD-01 (decision 28, proposed): rental window and blocked days. */
  availability?: AvailabilityPeriods | null;
  /** O19 (proposed): the last stock changes, newest last. */
  stockAdjustments?: StockAdjustment[];
  /** INV-05 (proposed): unit codes derived from a prefix and a range; no per-unit records. */
  /**
   * INV-05 unit codes. AIF-23 (optional, approved by the owner through Tariq): `location` is where untagged units are kept, and `units`
   * holds the location and condition recorded for single units by code. Both may be absent on older records.
   */
  tracking?: { prefix: string; first: number; count: number; location?: string; units?: Record<string, { location?: string; condition?: string; updatedAt?: string }> } | null;
  /** PROD-12 (decision 29, proposed): an equipment package is a record in products with isPackage and its component list. */
  isPackage?: boolean;
  package?: { items: { productId: string; quantity: number }[] } | null;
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
