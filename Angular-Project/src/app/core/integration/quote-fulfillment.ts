import type { BookingRecord } from '../models/booking.model';
import type { Product } from '../models/product.model';
import type { ServiceRecord } from '../models/service.model';
import { checkBookingAvailability } from '../services/booking-availability-rules';
import type { QuoteRequest, ServiceFulfillment, SupplierQuote } from '../../features/customer/events/models/quote-request.model';

/**
 * What an accepted offer must contain so it can be fulfilled (see docs/QUOTE-FULFILLMENT.md). Pure rules, no HTTP.
 * Every check here runs in the browser only: MockAPI cannot enforce who owns a listing or reserve a slot.
 */

export interface FulfillmentLine {
  itemId: string;
  offeredQuantity: number;
  unitPrice?: number;
  kind?: SupplierQuote['items'][number]['kind'] | '';
  productId?: string;
  serviceId?: string;
  packageId?: string | null;
  rentalPeriod?: { startDate: string; endDate: string } | null;
}

export interface FulfillmentDraft {
  lines: FulfillmentLine[];
  fulfillment?: ServiceFulfillment | null;
  deliveryFee?: number;
  deposit?: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const MAX_NOTES = 500;

const realDate = (d: unknown): d is string => typeof d === 'string' && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const clock = (t: unknown): number | null => {
  const m = typeof t === 'string' ? /^(\d{2}):(\d{2})$/.exec(t) : null;
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const money = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100000;
const days = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
export const todayIso = (now: number): string => new Date(now + 3 * 3600_000).toISOString().slice(0, 10); // Jordan time

/** Shape and required details. Returns field errors; empty object means the draft is complete. */
export function fulfillmentErrors(draft: FulfillmentDraft, now = Date.now()): Record<string, string> {
  const errors: Record<string, string> = {};
  const today = todayIso(now);
  const offered = draft.lines.filter((l) => l.offeredQuantity > 0);
  const services = offered.filter((l) => l.kind === 'service');
  for (const l of offered) {
    if (l.kind !== 'purchase' && l.kind !== 'rental' && l.kind !== 'service') {
      errors[`kind-${l.itemId}`] = 'Choose purchase, equipment rental or service booking.';
    } else if (l.kind === 'service') {
      if (!l.serviceId) errors[`listing-${l.itemId}`] = 'Choose the service you offer.';
      if (l.offeredQuantity !== 1) errors[`qty-${l.itemId}`] = 'A service booking is quantity 1.';
    } else {
      if (!l.productId) errors[`listing-${l.itemId}`] = 'Choose the product you offer.';
      if (l.kind === 'rental') {
        const p = l.rentalPeriod;
        if (!p || !realDate(p.startDate) || !realDate(p.endDate)) errors[`period-${l.itemId}`] = 'Enter the rental start and end dates.';
        else if (p.startDate < today) errors[`period-${l.itemId}`] = 'The rental cannot start in the past.';
        else if (p.endDate <= p.startDate) errors[`period-${l.itemId}`] = 'The rental must end after it starts.';
      }
    }
  }
  if (services.length > 1) errors['lines'] = 'One quote can book one service. Send a separate request for another service.';
  const hasRental = offered.some((l) => l.kind === 'rental');
  if (draft.deliveryFee !== undefined && !money(draft.deliveryFee)) errors['deliveryFee'] = 'Enter a delivery fee of 0 or more.';
  if (draft.deposit !== undefined && draft.deposit !== 0 && !money(draft.deposit)) errors['deposit'] = 'Enter a deposit of 0 or more.';
  else if (draft.deposit && !hasRental) errors['deposit'] = 'A deposit applies only to an equipment rental line.';

  const f = draft.fulfillment;
  if (services.length === 1) {
    const line = services[0];
    if (!f) errors['fulfillment'] = 'Add the booking details: event type, date and time, guests and location.';
    else {
      const start = clock(f.schedule?.startTime);
      const end = clock(f.schedule?.endTime);
      const text = (v: unknown, min: number, max: number) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
      if (f.serviceId !== line.serviceId) errors['fulfillment'] = 'The booking details must be for the service on the line.';
      else if ((f.packageId || null) !== (line.packageId || null)) errors['fulfillment'] = 'The booking package must match the package on the line.';
      else if (!text(f.eventType, 2, 60)) errors['fulfillment'] = 'Enter the event type.';
      else if (!realDate(f.schedule?.date)) errors['fulfillment'] = 'Enter a valid booking date.';
      else if (f.schedule.date < today) errors['fulfillment'] = 'The booking date cannot be in the past.';
      else if (start === null || end === null || start >= end) errors['fulfillment'] = 'Enter a start time that is before the end time.';
      else if (!Number.isInteger(f.guests) || f.guests < 1 || f.guests > 100000) errors['fulfillment'] = 'Enter the number of guests.';
      else if (!text(f.location?.address, 3, 160) || !text(f.location?.city, 1, 60)) errors['fulfillment'] = 'Enter the event address and city.';
      else if (f.notes !== undefined && (typeof f.notes !== 'string' || f.notes.length > MAX_NOTES)) errors['fulfillment'] = `Notes can be at most ${MAX_NOTES} characters.`;
    }
  } else if (f) errors['fulfillment'] = 'Booking details belong to a service line. Remove them or add the service line.';
  return errors;
}

/** The records a draft points at, already read from the catalogues. */
export interface ListingRecords {
  products: readonly Product[];
  services: readonly ServiceRecord[];
  bookings: readonly BookingRecord[];
  /** Equipment rental availability, answered by AvailabilityService (it may be asked for the same product more than once). */
  rentalFree: (productId: string, startDate: string, endDate: string, quantity: number) => boolean;
}

/** Ownership, offer type, stock, package and slot. First problem per line; empty object means every listing is fine. */
export function listingErrors(draft: FulfillmentDraft, companyId: string, records: ListingRecords, now = Date.now()): Record<string, string> {
  const errors: Record<string, string> = {};
  const today = todayIso(now);
  for (const l of draft.lines.filter((x) => x.offeredQuantity > 0)) {
    if (l.kind === 'service') {
      const service = records.services.find((s) => String(s.id) === String(l.serviceId));
      if (!service || String(service.companyId) !== String(companyId)) errors[`listing-${l.itemId}`] = 'You can only offer a service that belongs to your company.';
      else if (service.status !== 'published') errors[`listing-${l.itemId}`] = 'That service is not published.';
      else if (service.packages.length && !service.packages.some((p) => p.id === l.packageId)) errors[`package-${l.itemId}`] = 'Choose one of the packages of that service.';
      else if (!service.packages.length && l.packageId) errors[`package-${l.itemId}`] = 'That service has no packages.';
      else if (draft.fulfillment) {
        const f = draft.fulfillment;
        const slot = checkBookingAvailability(service, { date: f.schedule.date, startTime: f.schedule.startTime, endTime: f.schedule.endTime, guests: f.guests }, records.bookings, today);
        if (!slot.available) errors['fulfillment'] = slot.reason;
      }
    } else if (l.kind === 'purchase' || l.kind === 'rental') {
      const product = records.products.find((p) => String(p.id) === String(l.productId));
      if (!product || String(product.companyId) !== String(companyId)) errors[`listing-${l.itemId}`] = 'You can only offer a product that belongs to your company.';
      else if (product.status !== 'published') errors[`listing-${l.itemId}`] = 'That product is not published.';
      else if (l.kind === 'purchase') {
        if (product.offerType === 'rent' || !product.sale) errors[`listing-${l.itemId}`] = 'That product is not for sale.';
        else if (product.stock.forSale < l.offeredQuantity) errors[`qty-${l.itemId}`] = `Only ${product.stock.forSale} in stock for sale.`;
      } else {
        const p = l.rentalPeriod;
        if (product.offerType === 'sale' || !product.rental) errors[`listing-${l.itemId}`] = 'That product is not for rent.';
        else if (p && realDate(p.startDate) && realDate(p.endDate)) {
          const nights = days(p.startDate, p.endDate);
          if (nights < product.rental.minDays || nights > product.rental.maxDays) errors[`period-${l.itemId}`] = `Rent it for ${product.rental.minDays} to ${product.rental.maxDays} days.`;
          else if (product.stock.forRent < l.offeredQuantity) errors[`qty-${l.itemId}`] = `Only ${product.stock.forRent} available for rent.`;
          else if (!records.rentalFree(product.id, p.startDate, p.endDate, l.offeredQuantity)) errors[`period-${l.itemId}`] = 'Not enough units are free on those dates.';
        }
      }
    }
  }
  return errors;
}

/**
 * '' when the quote has everything needed to fulfil it. A quote sent before these details existed (a line without a kind,
 * or a service line without booking details) is text-only: it stays readable but cannot be accepted or paid.
 */
export function quoteFulfillmentProblem(quote: SupplierQuote): string {
  const lines = (quote.items ?? []).map((i) => ({
    itemId: i.itemId, offeredQuantity: i.offeredQuantity, kind: i.kind, productId: i.productId, serviceId: i.serviceId, packageId: i.packageId ?? null, rentalPeriod: i.rentalPeriod ?? null,
  }));
  if (!lines.length || lines.some((l) => !l.kind)) return 'This offer is text-only. Ask the supplier for a new offer with the listing and booking details before you accept it.';
  if (quote.items.some((i) => (i.kind === 'purchase' && i.offerMode !== 'sale') || (i.kind === 'rental' && i.offerMode !== 'rent'))) return 'This offer is missing its purchase or rental mode.';
  // dates are judged as of the day the offer was sent, so an offer does not turn text-only just because time passed
  const first = Object.values(fulfillmentErrors({ lines, fulfillment: quote.fulfillment ?? null, deliveryFee: quote.deliveryFee, deposit: quote.deposit }, Date.parse(quote.createdAt) || 0))[0];
  return first ?? '';
}

/** What the customer commits to: the lines plus one delivery fee. The refundable deposit is not part of it. */
export const quoteCommitment = (q: Pick<SupplierQuote, 'items' | 'deliveryFee'>): number =>
  Math.round((q.items.reduce((s, i) => s + Math.round(i.subtotal * 1000), 0) + Math.round((q.deliveryFee ?? 0) * 1000))) / 1000;

/**
 * The booking request the customer's Continue creates from an accepted SERVICE quote. The agreed version stays fixed:
 * the price is the quote commitment and the link back is rfqId + acceptedQuoteId (the budget ledger matches on both).
 */
export function bookingDraftFromQuote(
  request: Pick<QuoteRequest, 'id' | 'eventId' | 'customerId' | 'acceptedQuoteId'>,
  quote: SupplierQuote,
  service: ServiceRecord,
): Omit<BookingRecord, 'id' | 'bookingNumber' | 'createdAt' | 'statusHistory'> {
  if (request.acceptedQuoteId !== quote.id || quote.rfqId !== String(request.id)) throw new Error('This quote is not the accepted offer of the request.');
  const f = quote.fulfillment;
  if (!f || quoteFulfillmentProblem(quote)) throw new Error('This offer has no booking details.');
  if (String(service.id) !== String(f.serviceId) || String(service.companyId) !== String(quote.companyId)) throw new Error('The service does not belong to the supplier of this offer.');
  const pack = service.packages.find((p) => p.id === f.packageId);
  const total = quoteCommitment(quote);
  return {
    customerId: String(request.customerId),
    companyId: String(quote.companyId),
    serviceId: service.id,
    serviceType: service.serviceType,
    eventId: String(request.eventId),
    serviceSnapshot: { name: service.name },
    eventType: f.eventType,
    schedule: { ...f.schedule },
    guests: f.guests,
    package: pack ? { id: pack.id, name: pack.name } : { id: '', name: '' },
    menuSelection: [],
    location: { ...f.location },
    notes: f.notes ?? '',
    pricing: { base: Math.round((total - (quote.deliveryFee ?? 0)) * 1000) / 1000, extras: quote.deliveryFee ? [{ name: 'Delivery', price: quote.deliveryFee }] : [], total, currency: quote.currency },
    status: 'pending',
    paymentId: null,
    paymentRequired: true,
    rfqId: String(request.id),
    acceptedQuoteId: quote.id,
    acceptedQuoteVersion: quote.version,
  };
}
