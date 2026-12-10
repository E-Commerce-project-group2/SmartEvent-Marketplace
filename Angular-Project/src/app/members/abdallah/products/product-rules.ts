import { bufferOfProduct } from '../../../core/integration/equipment-calendar';
import type { CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';
import { rentalCost, rentalDateError, rentalDays } from '../../../features/customer/rentals/rental-estimate';
import { availableKeepingOverdue } from '../../../core/services/overdue-hold';
import { todayInAmman } from '../../../core/services/stock-rules';
import { periodAllowsDate, periodError } from '../../../core/services/availability-periods';

/**
 * PROD-04: the checks and the price on Product Details, as plain functions.
 * The price comes from rentalCost() and the days from rentalDays() of the rental module, the same functions the cart
 * checkout uses, so the page and the checkout always show the same numbers. Days = end date minus start date.
 */

export interface RentalReservation {
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
  createdAt?: string | null;
}

export const buyLineId = (productId: string): string => `buy-${productId}`;
export const rentLineId = (productId: string, startDate: string, endDate: string): string => `rent-${productId}-${startDate}-${endDate}`;

export interface BuyCheck {
  error: string;
  /** Units that can still be added: sale stock minus the units already in the cart. */
  remaining: number;
  inCart: number;
}

/** Sale: the units already in the cart (from any page) and the new ones must fit in sale stock. */
export function checkBuy(product: Product, quantity: number, cartLines: readonly CartLine[]): BuyCheck {
  const inCart = cartLines.filter((line) => line.mode === 'buy' && line.productId === product.id).reduce((sum, line) => sum + line.quantity, 0);
  const remaining = Math.max(0, product.stock.forSale - inCart);
  const result = (error: string): BuyCheck => ({ error, remaining, inCart });
  if (!product.sale) return result('This product is not for sale.');
  if (!Number.isInteger(quantity) || quantity < 1) return result('Enter a whole number of 1 or more.');
  if (cartLines.some((line) => line.lineId === buyLineId(product.id))) return result('This product is already in your cart. Change its quantity in the cart.');
  if (quantity > remaining) {
    return result(inCart > 0
      ? `You already have ${inCart} in your cart. Only ${remaining} more can be bought.`
      : `Choose a quantity from 1 to ${product.stock.forSale}.`);
  }
  return result('');
}

export interface RentRequest { startDate: string; endDate: string; quantity: number }

export interface RentCheck {
  error: string;
  days: number;
  /** Units free for the whole period: rental stock minus rentals and cart lines on those dates. */
  available: number;
  /** The price breakdown, the same as the checkout shows. Null until the dates and quantity are valid. */
  cost: ReturnType<typeof rentalCost> | null;
}

/**
 * Rental: dates, quantity, availability and price. Rentals of the product (pending, approved, delivered) and the rent
 * lines already in the cart count as reserved on the requested dates, exactly as the checkout counts them.
 */
export function checkRent(product: Product, request: RentRequest, reservations: readonly RentalReservation[], cartLines: readonly CartLine[]): RentCheck {
  const terms = product.rental;
  const fail = (error: string, days = 0, available = 0): RentCheck => ({ error, days, available, cost: null });
  if (!terms) return fail('This product is not for rent.');
  const { startDate, endDate, quantity } = request;
  const dateError = rentalDateError(terms, startDate, endDate);
  if (dateError) return fail(dateError);
  const days = rentalDays(startDate, endDate);
  const periodProblem = periodError(product.availability, startDate, endDate); // PROD-01: the company's rental window and blocked days
  if (periodProblem) return fail(periodProblem, days);

  const inCart = cartLines.filter((line) => line.mode === 'rent' && line.productId === product.id && line.rental);
  if (inCart.some((line) => line.lineId === rentLineId(product.id, startDate, endDate))) {
    return fail('This rental is already in your cart. Change its quantity in the cart.', days);
  }
  const cartReservations: RentalReservation[] = inCart.map((line) => ({ quantity: line.quantity, status: 'pending', period: line.rental! }));
  const available = availableKeepingOverdue(product.stock.forRent, [...reservations, ...cartReservations] as never, startDate, endDate, todayInAmman(), bufferOfProduct(product));

  if (!Number.isInteger(quantity) || quantity < 1) return fail('Enter a whole number of 1 or more.', days, available);
  if (quantity > available) {
    const cartUnits = availableKeepingOverdue(product.stock.forRent, [...reservations] as never, startDate, endDate, todayInAmman(), bufferOfProduct(product)) - available;
    if (available === 0) return fail('No units are available for these dates.', days, 0);
    return fail(cartUnits > 0
      ? `Your cart already holds ${cartUnits} for these dates. Only ${available} more can be rented.`
      : `Only ${available} available for these dates.`, days, available);
  }
  return { error: '', days, available, cost: rentalCost(terms, days, quantity, true) };
}

/**
 * PROD-03 "event date" filter: can this product be rented on that day? True when it has rental terms and at least one
 * rental unit is free for the night that starts on `date` (pending, approved and delivered rentals count as reserved; units that are out
 * past their end date stay held until the company records the return; the end date is not occupied). Products that are only for sale are not date-bound and are not matched.
 */
export function rentableOnDate(product: Product, date: string, reservations: readonly RentalReservation[]): boolean {
  if (!product.rental || !date || !Number.isFinite(Date.parse(date))) return false;
  if (!periodAllowsDate(product.availability, date)) return false;
  const next = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
  return availableKeepingOverdue(product.stock.forRent, [...reservations] as never, date, next, todayInAmman(), bufferOfProduct(product)) > 0;
}
