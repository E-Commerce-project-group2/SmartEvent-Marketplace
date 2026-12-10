import type { Product } from '../models/product.model';

/**
 * One answer to "does this product have units?" for every page of Products & Inventory.
 *
 * A product keeps two truths about stock: the two pools (stock.forSale and stock.forRent), which Product Details, the cart and the checkout
 * read, and the flat fields quantity, availableQuantity and isAvailable, which StockService writes for older readers. They can disagree:
 * a product with 0 for sale and 5 for rent has isAvailable true, so a flat-field filter showed a sale-only shopper an item the checkout then
 * refused, and a record without isAvailable reads as unavailable even with stock. The pools are what the checkout charges against, so every
 * listing, search, compare and details decision reads the pools through these functions. The flat fields are still written, never read here.
 * Rental units here mean the stock a company owns for rent; whether they are free on given dates is the date-based rule (checkRent, AvailabilityService).
 */
export type OfferMode = 'sale' | 'rent';

const whole = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Units that can be bought: 0 when the product is not for sale. */
export function saleUnits(p: Pick<Product, 'sale' | 'stock'>): number {
  return p.sale ? whole(p.stock?.forSale) : 0;
}

/** Units owned for rent: 0 when the product is not for rent. */
export function rentUnits(p: Pick<Product, 'rental' | 'stock'>): number {
  return p.rental ? whole(p.stock?.forRent) : 0;
}

/** True when a buyer (mode sale), a renter (mode rent) or either (no mode) can find at least one unit. */
export function hasUnits(p: Pick<Product, 'sale' | 'rental' | 'stock'>, mode?: OfferMode | ''): boolean {
  if (mode === 'sale') return saleUnits(p) > 0;
  if (mode === 'rent') return rentUnits(p) > 0;
  return saleUnits(p) > 0 || rentUnits(p) > 0;
}

/** The one line Compare shows: what is reported for each pool the product offers. */
export function stockSummary(p: Pick<Product, 'sale' | 'rental' | 'stock'>): string {
  if (!hasUnits(p)) return 'No verified units available';
  const parts = [p.sale ? `${saleUnits(p)} for sale` : '', p.rental ? `${rentUnits(p)} for rent` : ''].filter(Boolean);
  return `Reported: ${parts.join(', ')}. Confirm with company.`;
}
