import type { Product } from '../../../core/models/product.model';
import { periodError } from '../../../core/services/availability-periods';
import { rentalCost, rentalDateError, rentalDays } from '../../../features/customer/rentals/rental-estimate';

/**
 * PROD-05: what the comparison table shows for one product on the chosen rental dates. The days and the price come from the rental
 * module's own `rentalDays` and `rentalCost` (the functions the checkout uses), so the table and the checkout always show the same
 * numbers; the availability comes from `AvailabilityService`. The total includes the delivery fee and the deposit, as the cart checkout
 * does (rent-now checkout can use pickup, which has no delivery fee).
 */
export interface RentalRequest {
  startDate: string;
  endDate: string;
  quantity: number;
}

export interface RentalColumn {
  /** Why nothing can be calculated for this product on these dates (not for rent, rental period outside its limits). Empty when it can. */
  error: string;
  days: number;
  cost: ReturnType<typeof rentalCost> | null;
  /** Units free on every day of the period, from AvailabilityService. Null when it could not be checked. */
  available: number | null;
  /** True when fewer units are free than requested. */
  short: boolean;
}

/** The request itself is valid when both dates are set and in order and the quantity is a whole number of 1 or more. */
export function requestError(request: RentalRequest): string {
  if (!request.startDate || !request.endDate) return '';
  if (!Number.isInteger(request.quantity) || request.quantity < 1) return 'Enter a whole number of 1 or more.';
  if (request.endDate <= request.startDate) return 'The end date must be after the start date.';
  return '';
}

export function rentalColumn(product: Product, request: RentalRequest, available: number | null): RentalColumn {
  const none = (error: string): RentalColumn => ({ error, days: 0, cost: null, available: null, short: false });
  const terms = product.rental;
  if (!terms || product.offerType === 'sale') return none('Not for rent');
  const dateError = rentalDateError(terms, request.startDate, request.endDate);
  if (dateError) return none(dateError);
  const periodProblem = periodError(product.availability, request.startDate, request.endDate);
  if (periodProblem) return none(periodProblem);
  const days = rentalDays(request.startDate, request.endDate);
  return { error: '', days, cost: rentalCost(terms, days, request.quantity, true), available, short: available !== null && request.quantity > available };
}
