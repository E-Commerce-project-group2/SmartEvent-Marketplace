import type { Product } from '../models/product.model';
import { ACTIVE_RENTAL_STATUSES, isAre, plural } from './product-archive';
import { bufferOfProduct } from '../integration/equipment-calendar';
import { peakRentalDemand, unitsWaiting } from './stock-rules';
import type { OrderLike, RentalLike } from './stock-rules';

/**
 * INV-04: sale and rental conflicts as plain functions, so they can be tested without Angular or MockAPI.
 *
 * The two stock pools stay separate (open decision 9): a sale never takes a rental unit and a rental never takes a sale unit.
 * A conflict is therefore not "the same unit is sold and rented". It is a pool that can no longer cover what customers were
 * promised from it, or a pool the product no longer offers while customers still hold promises in it:
 *   - sale pool:   units on orders waiting for the company (`placed`) against sale stock (`stock.forSale`)
 *   - rental pool: the most units active rentals need at the same time against rental stock (`stock.forRent`)
 * Confirmed orders have already left the sale pool (decision 24), so they are not a conflict.
 * Nothing here changes data: pages use it to show a problem, and Manage Products uses `offerChangeError` to refuse the change.
 */

export type ConflictCode = 'sale-over-waiting' | 'rent-over-active' | 'sale-not-offered' | 'rent-not-offered' | 'pool-not-offered' | 'flat-fields';

export interface InventoryConflict {
  code: ConflictCode;
  /** error: customers cannot be served as promised. warning: stock or data to look at. */
  level: 'error' | 'warning';
  message: string;
}

type Offered = { sale: boolean; rent: boolean };

const sumQuantity = (rentals: readonly RentalLike[]): number => rentals.reduce((total, rental) => total + rental.quantity, 0);
const activeRentals = (rentals: readonly RentalLike[], productId: string): RentalLike[] =>
  rentals.filter((rental) => rental.productId === productId && ACTIVE_RENTAL_STATUSES.includes(rental.status));
const waitingOrders = (orders: readonly OrderLike[], productId: string): OrderLike[] =>
  orders.filter((order) => order.status === 'placed' && order.items.some((item) => item.productId === productId));

/** Every conflict of one product, errors first. An empty list means the two pools cover their promises. */
export function inventoryConflicts(product: Product, orders: readonly OrderLike[], rentals: readonly RentalLike[], today: string): InventoryConflict[] {
  const found: InventoryConflict[] = [];
  const offersSale = !!product.sale;
  const offersRent = !!product.rental;
  const waiting = unitsWaiting(orders, product.id);
  const active = activeRentals(rentals, product.id);

  if (offersRent) {
    const needed = peakRentalDemand(rentals, product.id, today, bufferOfProduct(product));
    if (needed > product.stock.forRent) {
      found.push({ code: 'rent-over-active', level: 'error', message: `Active rentals need ${plural(needed, 'unit')} at the same time, but rental stock is ${product.stock.forRent}.` });
    }
  } else if (active.length) {
    found.push({ code: 'rent-not-offered', level: 'error', message: `The product is not offered for rent, but ${plural(active.length, 'rental')} (${plural(sumQuantity(active), 'unit')}) ${isAre(active.length)} still active.` });
  }

  if (offersSale) {
    if (waiting > product.stock.forSale) {
      found.push({ code: 'sale-over-waiting', level: 'warning', message: `${plural(waiting, 'unit')} ${isAre(waiting)} waiting to be confirmed, but sale stock is ${product.stock.forSale}.` });
    }
  } else if (waiting > 0) {
    found.push({ code: 'sale-not-offered', level: 'error', message: `The product is not offered for sale, but ${plural(waiting, 'unit')} ${isAre(waiting)} waiting to be confirmed, so they cannot be confirmed.` });
  }

  const strayPools = [!offersSale && product.stock.forSale > 0 ? 'sale' : '', !offersRent && product.stock.forRent > 0 ? 'rental' : ''].filter(Boolean);
  if (strayPools.length) {
    found.push({ code: 'pool-not-offered', level: 'warning', message: `There are units in ${strayPools.join(' and ')} stock, but the product does not offer ${strayPools.join(' or ')}.` });
  }
  if (product.quantity !== product.stock.forSale + product.stock.forRent || product.availableQuantity > product.quantity) {
    found.push({ code: 'flat-fields', level: 'warning', message: 'The total and available quantities do not match the sale and rental stock. Update the stock to correct them.' });
  }

  return found.sort((a, b) => Number(b.level === 'error') - Number(a.level === 'error'));
}

/**
 * Why the offer type of a product cannot change to `next` now, or null when it can. A product cannot stop being for sale
 * while orders wait for the company, and cannot stop being for rent while rentals are active, because the units those
 * customers were promised would have no pool left. Shown by Manage Products before it saves.
 */
export function offerChangeError(current: Pick<Product, 'id' | 'sale' | 'rental'>, next: Offered, orders: readonly OrderLike[], rentals: readonly RentalLike[]): string | null {
  const problems: string[] = [];
  // i18n (translateText, "Known message: detail"): a fixed, dictionary-registered head before the colon; the
  // count-specific detail after it is kept exactly as written, since it is never itself a dictionary key.
  if (current.rental && !next.rent) {
    const active = activeRentals(rentals, current.id);
    if (active.length) problems.push(`Cannot stop renting yet: ${plural(active.length, 'rental')} ${isAre(active.length)} still active (${plural(sumQuantity(active), 'unit')}). Finish or reject ${active.length === 1 ? 'it' : 'them'} before this product stops being for rent.`);
  }
  if (current.sale && !next.sale) {
    const orderCount = waitingOrders(orders, current.id).length;
    if (orderCount) problems.push(`Cannot stop selling yet: ${plural(orderCount, 'order')} (${plural(unitsWaiting(orders, current.id), 'unit')}) ${isAre(orderCount)} waiting for you. Confirm or cancel ${orderCount === 1 ? 'it' : 'them'} before this product stops being for sale.`);
  }
  return problems.length ? problems.join(' ') : null;
}

/** A note, not a block, for the stock correction: fewer sale units than the orders waiting for the company. */
export function saleCountWarning(newForSale: number, waitingUnits: number): string {
  return waitingUnits > newForSale
    ? `${plural(waitingUnits, 'unit')} ${isAre(waitingUnits)} waiting on orders. With ${newForSale} in sale stock you will not be able to confirm all of them.`
    : '';
}
