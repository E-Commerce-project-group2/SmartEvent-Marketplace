/**
 * INV-01 / INV-02: the stock rules as plain functions, so they can be tested without Angular or MockAPI.
 *
 * Two separate stock pools (open decision 9): sale stock (`stock.forSale`) and rental stock (`stock.forRent`).
 * - Sale stock is a stored counter. It goes down when the company confirms an order (decision 24).
 *   "Sold" is calculated from orders, it is never stored.
 * - Rental stock is never reduced by a rental. Availability is calculated from the rentals on the requested dates
 *   (decision 28). Pending rentals count as reserved (decisions 8 and 23); the end date is not occupied.
 * - Every rental count and demand figure below follows the SAME hold rule as the availability checks (core/integration/equipment-calendar.ts:
 *   a pending request stops holding units after PENDING_HOLD_DAYS and never past its start day; transit, overdue and the product's
 *   preparation buffer are counted), so Inventory never shows a number that Product Details, the cart or the checkout would not agree with.
 */
import { holdWindow, pendingHoldExpired } from '../integration/equipment-calendar';
import type { CalendarRental } from '../integration/equipment-calendar';

/** Orders that have been confirmed by the company. These units have left sale stock. */
export const SOLD_ORDER_STATUSES: readonly string[] = ['confirmed', 'shipped', 'delivered', 'completed'];
/** Orders waiting for the company. These units are still in sale stock. */
export const WAITING_ORDER_STATUSES: readonly string[] = ['placed'];
/** Rentals that have been accepted but not handed over yet, plus requests waiting for an answer. */
export const RESERVED_RENTAL_STATUSES: readonly string[] = ['pending', 'approved'];
/** Rentals whose units are with the customer now. Overdue rentals are still out. */
export const OUT_RENTAL_STATUSES: readonly string[] = ['delivered', 'overdue'];

/** Today in Amman as YYYY-MM-DD, the same day the rental pages use. */
export const todayInAmman = (): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());

export interface OrderLike {
  status: string;
  items: { productId: string; quantity: number }[];
}

export interface RentalLike {
  id?: string;
  productId: string;
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
  /** Optional: the hold rule uses them when the record has them (a real rental does). */
  delivery?: { deliveryDate?: string | null; returnDate?: string | null; actualReturnDate?: string | null } | null;
  createdAt?: string | null;
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function orderUnits(orders: readonly OrderLike[], productId: string, statuses: readonly string[]): number {
  return sum(orders.filter((order) => statuses.includes(order.status)).flatMap((order) =>
    order.items.filter((item) => item.productId === productId).map((item) => item.quantity)));
}

/** Units of a product on orders the company has confirmed (calculated, decision 24). */
export const unitsSold = (orders: readonly OrderLike[], productId: string): number => orderUnits(orders, productId, SOLD_ORDER_STATUSES);

/** Units of a product on orders that are still waiting for the company. */
export const unitsWaiting = (orders: readonly OrderLike[], productId: string): number => orderUnits(orders, productId, WAITING_ORDER_STATUSES);

function rentalUnits(rentals: readonly RentalLike[], productId: string, statuses: readonly string[]): number {
  return sum(rentals.filter((rental) => rental.productId === productId && statuses.includes(rental.status)).map((rental) => rental.quantity));
}

/** Units that are with customers now (delivered, or overdue and not yet returned). */
export const unitsRentedOut = (rentals: readonly RentalLike[], productId: string): number => rentalUnits(rentals, productId, OUT_RENTAL_STATUSES);

/**
 * Units promised for a future hand-over: approved rentals and requests waiting for an answer. With `today`, a pending request that no longer
 * holds units (decision 23, revised) is left out, exactly as the availability checks leave it out.
 */
export function unitsReserved(rentals: readonly RentalLike[], productId: string, today?: string): number {
  const live = today ? rentals.filter((rental) => !pendingHoldExpired(rental as CalendarRental, today)) : rentals;
  return rentalUnits(live, productId, RESERVED_RENTAL_STATUSES);
}

/**
 * The largest number of units of a product that active rentals hold at the same time, from `fromDate` on. It uses the hold window of the
 * availability rule: pending, approved, delivered and overdue rentals count, with outbound and return transit, the preparation buffer
 * (`bufferDays`, decision 28). A pending request that no longer holds (decision 23, revised) is not counted. The end of a window is free again,
 * so back-to-back rentals do not add up. One deliberate difference from the day-by-day availability rule: a rental that is overdue (out past its
 * end and not returned) keeps its units for as long as it is out, because this figure decides whether the company may own fewer units, and the
 * units with the customer are still owned units. Availability only releases them for dates after today.
 */
export function peakRentalDemand(rentals: readonly RentalLike[], productId: string, fromDate: string, bufferDays = 0): number {
  const events: { date: string; change: number }[] = [];
  for (const rental of rentals) {
    if (rental.productId !== productId) continue;
    const window = holdWindow({ id: String(rental.id ?? ''), ...rental } as CalendarRental, fromDate, bufferDays);
    if (!window || window.to <= fromDate) continue;
    events.push({ date: window.from > fromDate ? window.from : fromDate, change: rental.quantity });
    events.push({ date: window.overdue ? '9999-12-31' : window.to, change: -rental.quantity });
  }
  // at the same date, units coming back are counted before units going out (back-to-back rentals are allowed)
  events.sort((a, b) => a.date.localeCompare(b.date) || a.change - b.change);
  let demand = 0;
  let peak = 0;
  for (const event of events) {
    demand += event.change;
    peak = Math.max(peak, demand);
  }
  return peak;
}

/** An empty string when the new rental stock is allowed, otherwise the message to show. */
export function rentStockError(newForRent: number, rentals: readonly RentalLike[], productId: string, today: string, bufferDays = 0): string {
  const needed = peakRentalDemand(rentals, productId, today, bufferDays);
  return newForRent < needed
    ? `Rental stock cannot go below ${needed}: active rentals need that many units at the same time.`
    : '';
}

export type StockMode = 'sale' | 'rent';
export interface StockPools { forSale: number; forRent: number }
export interface StockLevels extends StockPools { quantity: number; availableQuantity: number }

/**
 * The new stock numbers after units are taken (negative delta) or given back (positive delta) in ONE pool.
 * The other pool is never touched. Throws when the pool would go below zero.
 */
export function applyStockChange(current: StockLevels, mode: StockMode, delta: number): StockLevels & { isAvailable: boolean } {
  if (!Number.isInteger(delta) || delta === 0) throw new Error('Enter a whole number of units.');
  const field = mode === 'sale' ? 'forSale' : 'forRent';
  const next = current[field] + delta;
  if (next < 0) throw new Error(`There are not enough units in ${mode === 'sale' ? 'sale' : 'rental'} stock.`);
  const quantity = current.quantity + delta;
  const availableQuantity = Math.max(0, current.availableQuantity + delta);
  return { ...current, [field]: next, quantity, availableQuantity, isAvailable: availableQuantity > 0 };
}

/**
 * The stock numbers after the owner counts the shelves. The flat fields stay in step with the two pools:
 * quantity = forSale + forRent, and units that are already taken stay out of availableQuantity.
 */
export function applyStockCount(current: StockLevels, forSale: number, forRent: number): StockLevels & { isAvailable: boolean } {
  if (![forSale, forRent].every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Stock must be a whole number, 0 or more.');
  const taken = Math.max(0, current.quantity - current.availableQuantity);
  const quantity = forSale + forRent;
  const availableQuantity = Math.max(0, quantity - taken);
  return { forSale, forRent, quantity, availableQuantity, isAvailable: availableQuantity > 0 };
}

/** A pool with this many units or fewer is "low stock" (inventory page flag and INV-03 alert). */
export const LOW_STOCK_LIMIT = 3;

export interface LowStockAlert {
  pool: StockMode;
  /** Units left in the pool after the change. */
  units: number;
}

/**
 * INV-03: which pools just ran low. A pool alerts once when it falls from above the limit to the limit or below,
 * and once more when it runs out (from above 0 to 0). Staying low, or rising, never alerts again.
 * Only pools the product offers are checked (`offered`), so a sale-only product never alerts for rental stock.
 */
export function lowStockAlerts(before: StockPools, after: StockPools, offered: { sale: boolean; rent: boolean }): LowStockAlert[] {
  const alerts: LowStockAlert[] = [];
  const check = (pool: StockMode, was: number, now: number): void => {
    if (now >= was) return;
    if ((was > LOW_STOCK_LIMIT && now <= LOW_STOCK_LIMIT) || (was > 0 && now === 0)) alerts.push({ pool, units: now });
  };
  if (offered.sale) check('sale', before.forSale, after.forSale);
  if (offered.rent) check('rent', before.forRent, after.forRent);
  return alerts;
}
