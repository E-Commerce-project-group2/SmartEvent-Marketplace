import type { Product } from '../models/product.model';
import type { OrderLike, RentalLike } from './stock-rules';

/**
 * PROD-10: archive rules as plain functions, so they can be tested without Angular or MockAPI.
 *
 * Archiving takes a product off the market without deleting anything: status `archived`, `isActive` false and an
 * `archivedAt` time. Orders and rentals keep pointing to the product and keep working (the company can still confirm,
 * ship, collect and settle them); stock is left as it is. Every public page already requires `status === 'published'`,
 * so an archived product is not offered to new customers, cannot be added to a cart and cannot be rented.
 * Restoring puts it back as a draft, so the company checks it before publishing again.
 * A suspended product is the administrator's decision: the company can neither archive it nor restore it.
 */

/** Orders that are not finished yet: waiting for the company, or confirmed and on their way. */
export const OPEN_ORDER_STATUSES: readonly string[] = ['placed', 'confirmed', 'shipped'];
/** Rentals that still hold or will hold units: waiting, approved, with the customer, or late. */
export const ACTIVE_RENTAL_STATUSES: readonly string[] = ['pending', 'approved', 'delivered', 'overdue'];

type WithStatus = Pick<Product, 'status'>;

/** "1 order", "2 orders": the count with the right word. */
export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;
/** "is" for one, "are" for anything else. */
export const isAre = (count: number): string => (count === 1 ? 'is' : 'are');

/** Shown next to the Visibility choice for statuses an edit never changes. */
export const KEPT_STATUS_NOTES: Readonly<Record<string, string>> = {
  suspended: 'The administrator suspended this product. You can edit it, but it stays hidden until the administrator restores it.',
  pending: 'This product is waiting for review. Saving does not change that.',
  archived: 'This product is archived. Restore it from the list to edit it again.',
};

/** Why this product cannot be archived now, or null when it can. */
export function archiveError(product: WithStatus): string | null {
  if (product.status === 'suspended') return 'An administrator suspended this product, so it cannot be archived. Contact the administrator.';
  if (product.status === 'archived') return 'This product is already archived.';
  return null;
}

/** Why this product cannot be restored now, or null when it can. */
export function restoreError(product: WithStatus): string | null {
  if (product.status === 'archived') return null;
  if (product.status === 'suspended') return 'An administrator suspended this product. Only the administrator can restore it.';
  return 'Only archived products can be restored.';
}

export function archiveChanges(now: string): Record<string, unknown> {
  return { status: 'archived', isActive: false, archivedAt: now };
}

/** A restored product is a draft again: hidden until the company publishes it. */
export function restoreChanges(): Record<string, unknown> {
  return { status: 'draft', isActive: true, archivedAt: null };
}

export interface ArchiveImpact {
  openOrders: number;
  openOrderUnits: number;
  activeRentals: number;
  activeRentalUnits: number;
  /** Rental requests still waiting for the company's answer. */
  pendingRentals: number;
}

/** What is still running on the product. Shown before archiving; none of it is cancelled or changed. */
export function archiveImpact(productId: string, orders: readonly OrderLike[], rentals: readonly RentalLike[]): ArchiveImpact {
  const impact: ArchiveImpact = { openOrders: 0, openOrderUnits: 0, activeRentals: 0, activeRentalUnits: 0, pendingRentals: 0 };
  for (const order of orders) {
    if (!OPEN_ORDER_STATUSES.includes(order.status)) continue;
    const lines = order.items.filter((item) => item.productId === productId);
    if (!lines.length) continue;
    impact.openOrders += 1;
    impact.openOrderUnits += lines.reduce((total, item) => total + item.quantity, 0);
  }
  for (const rental of rentals) {
    if (rental.productId !== productId || !ACTIVE_RENTAL_STATUSES.includes(rental.status)) continue;
    impact.activeRentals += 1;
    impact.activeRentalUnits += rental.quantity;
    if (rental.status === 'pending') impact.pendingRentals += 1;
  }
  return impact;
}

/**
 * Rental requests waiting for an answer hold the archive back. Yaqeen's RentalService.updateStatus re-reads the product with
 * getRentalProduct, which needs `published`, so a pending request on an archived product could only be rejected, never approved.
 * (Approved and delivered rentals, and every order, carry on normally.) Once that check accepts archived products, this block can go.
 */
export function archiveBlockedByRentals(impact: ArchiveImpact | null): string | null {
  // fails safely: without the rentals there is no way to know that no request is waiting
  if (!impact) return 'The open orders and rentals could not be checked, so the product cannot be archived now. Please try again.';
  if (!impact.pendingRentals) return null;
  const n = impact.pendingRentals;
  // i18n (translateText, "Known message: detail"): the fixed head before the colon is a registered dictionary entry;
  // the count-specific detail after it is never a dictionary key by itself, so it is kept exactly as written, in English.
  return `Archiving is on hold: ${plural(n, 'rental request')} ${isAre(n)} waiting for your answer. Approve or reject ${n === 1 ? 'it' : 'them'} first: a request cannot be approved once the product is archived.`;
}

/** Records that point to the product. `null` in place of a count means that source could not be read. */
export interface Dependencies {
  orders: number | null;
  rentals: number | null;
  reviews: number | null;
  comments: number | null;
  /** Published or draft packages that include this product as a component (PROD-12). Deleting the component would break them. */
  packages: number | null;
}

/** Every order and rental that mentions the product, whatever its status (cancelled ones are history too). */
export function countTransactions(productId: string, orders: readonly OrderLike[], rentals: readonly Pick<RentalLike, 'productId'>[]): { orders: number; rentals: number } {
  return {
    orders: orders.filter((order) => order.items.some((item) => item.productId === productId)).length,
    rentals: rentals.filter((rental) => rental.productId === productId).length,
  };
}

/**
 * Why this product cannot be deleted for good, or null when it can. Only a draft or an already-archived product with
 * no history at all may be deleted — never a product still live (published, pending or suspended). When any source
 * of references could not be read (`null`), the answer is no: it fails safely, never a guess.
 */
export function deleteBlocker(product: WithStatus, deps: Dependencies | null): string | null {
  if (product.status !== 'draft' && product.status !== 'archived') {
    return 'Only drafts and archived products can be deleted. Archive this product instead: its orders and rentals stay on record.';
  }
  if (!deps || Object.values(deps).some((count) => count === null)) {
    return 'Its orders, rentals, reviews, comments and packages could not be checked, so it cannot be deleted now. Try again, or archive it instead.';
  }
  const { orders, rentals, reviews, comments, packages } = deps as Record<keyof Dependencies, number>;
  if (orders || rentals) return `Cannot be deleted: this product appears on ${plural(orders, 'order')} and ${plural(rentals, 'rental')}. Archive it instead so the history stays on record.`;
  if (reviews || comments) return 'Customers have written reviews or comments on this product. Archive it instead.';
  if (packages) return `Cannot be deleted: this product is used in ${plural(packages, 'package')}. Remove it from ${packages === 1 ? 'that package' : 'those packages'} first, or archive it instead.`;
  return null;
}

/**
 * Wording of the archive confirmation, from what is still running. The product's own name and photo are already shown
 * separately next to this text (the confirmation dialog), so this sentence no longer repeats the name — which also
 * keeps it a fixed, fully translatable sentence (the Arabic message dictionary has an exact entry for it).
 */
export function archiveMessage(_name: string, impact: ArchiveImpact | null): string {
  const base = 'This product will be hidden from customers and cannot be ordered or rented. Nothing is deleted and your stock is kept. You can restore it later as a draft.';
  if (!impact) return `${base} Still to note: its open orders and rentals could not be checked; they are not affected either way.`;
  const running = [
    impact.openOrders ? `${plural(impact.openOrders, 'open order')} (${plural(impact.openOrderUnits, 'unit')})` : '',
    impact.activeRentals ? `${plural(impact.activeRentals, 'active rental')} (${plural(impact.activeRentalUnits, 'unit')})` : '',
  ].filter(Boolean);
  return running.length ? `${base} Still to note: ${running.join(' and ')} will carry on as normal.` : base;
}
