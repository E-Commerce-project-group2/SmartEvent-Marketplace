/**
 * INV-07 (proposed, approved 2026-12-11): whether an order line or a rental really belongs to the product that now
 * holds its `productId`. The shared MockAPI project has had its `products` collection reseeded at least once, so a
 * handful of historical orders and rentals carry a `productId` that today's catalog has reassigned to a different,
 * unrelated product (confirmed live: ids 5 and 12). A record matched by id alone can therefore silently count
 * against the wrong product's stock, "needs attention" flags, and most-requested figures.
 *
 * Two signals are used together, never one alone:
 *   - name: does the record's own snapshot name match the product's current name?
 *   - timing: does the product's own `createdAt` sit at or before the record's `createdAt`? A product cannot
 *     genuinely be the subject of a record created before the product existed.
 *
 * A name mismatch alone never resolves anything by itself (a legitimate rename also mismatches the name, and must
 * never be silently dropped). Only a name mismatch CONFIRMED by an impossible timing (the product postdates the
 * record) is treated as a reused id. A name mismatch the timing cannot rule out is left in place and separately
 * flagged for a human to look at — never auto-excluded, never auto-trusted.
 *
 * Nothing here is a model, a resource, or an API contract: it is a pure filter applied to the same order and rental
 * arrays every caller already reads, so every consumer (Inventory, Admin Inventory Review, the rent panel, manage
 * products) can share the identical, already-tested rule.
 */

export type IdentityConfidence = 'match' | 'ambiguous' | 'stale';

export interface IdentityProduct {
  id: string;
  name: string;
  createdAt?: string | null;
}

/** One flagged line, for a "needs a human look" list. Never used to silently drop a record on its own. */
export interface IdentityFlag {
  kind: 'order' | 'rental';
  recordId: string;
  productId: string;
  recordedName: string;
  productName: string;
  confidence: 'ambiguous' | 'stale';
}

/**
 * Compares one product to the name and creation time a historical record snapshot about it.
 * `recordedName` empty or missing is treated as nothing to compare (a legacy record with no snapshot): `match`.
 */
export function recordIdentity(product: IdentityProduct, recordedName: string | null | undefined, recordCreatedAt?: string | null): IdentityConfidence {
  const recorded = (recordedName ?? '').trim();
  if (!recorded || recorded === product.name) return 'match';
  if (!product.createdAt || !recordCreatedAt) return 'ambiguous'; // no timing evidence either way: never guess
  const productCreated = Date.parse(product.createdAt);
  const recordCreated = Date.parse(recordCreatedAt);
  if (!Number.isFinite(productCreated) || !Number.isFinite(recordCreated)) return 'ambiguous';
  return productCreated > recordCreated ? 'stale' : 'ambiguous';
}

interface OrderItemLike {
  productId: string;
  quantity: number;
  nameSnapshot?: string | null;
}
interface OrderRecordLike {
  id?: string | number;
  createdAt?: string | null;
  items: readonly OrderItemLike[];
}
interface RentalRecordLike {
  id?: string | number;
  productId: string;
  createdAt?: string | null;
  productSnapshot?: { name?: string | null } | null;
}

/**
 * Orders with only their high-confidence-stale ITEMS removed (an order can hold several products; a reused id never
 * invalidates the order's other, genuine lines). Ambiguous and matching items are always kept, so a legitimate
 * historical sale — including one for a since-renamed product — is never dropped. `flags` lists every item that
 * was not a clean `match`, stale or not, for a human to review.
 */
export function trustedOrders<T extends OrderRecordLike>(orders: readonly T[], products: readonly IdentityProduct[]): { orders: T[]; flags: IdentityFlag[] } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const flags: IdentityFlag[] = [];
  const cleaned = orders.map((order) => {
    const items = order.items.filter((item) => {
      const product = byId.get(item.productId);
      if (!product) return true; // the product is gone entirely; nothing to compare, leave the historical line alone
      const confidence = recordIdentity(product, item.nameSnapshot, order.createdAt);
      if (confidence === 'match') return true;
      flags.push({ kind: 'order', recordId: String(order.id ?? ''), productId: item.productId, recordedName: item.nameSnapshot ?? '', productName: product.name, confidence });
      return confidence !== 'stale';
    });
    return items.length === order.items.length ? order : { ...order, items };
  });
  return { orders: cleaned, flags };
}

/**
 * Rentals with only the high-confidence-stale ones removed. Ambiguous and matching rentals are always kept, for the
 * same reason as `trustedOrders`. `flags` lists every rental that was not a clean `match`.
 */
export function trustedRentals<T extends RentalRecordLike>(rentals: readonly T[], products: readonly IdentityProduct[]): { rentals: T[]; flags: IdentityFlag[] } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const flags: IdentityFlag[] = [];
  const kept: T[] = [];
  for (const rental of rentals) {
    const product = byId.get(rental.productId);
    if (!product) { kept.push(rental); continue; }
    const confidence = recordIdentity(product, rental.productSnapshot?.name, rental.createdAt);
    if (confidence === 'match') { kept.push(rental); continue; }
    flags.push({ kind: 'rental', recordId: String(rental.id ?? ''), productId: rental.productId, recordedName: rental.productSnapshot?.name ?? '', productName: product.name, confidence });
    if (confidence !== 'stale') kept.push(rental);
  }
  return { rentals: kept, flags };
}
