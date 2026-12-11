import type { QuoteRequest, ServiceFulfillment, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { GOVERNORATES } from '../data/user-company.models';
import { fulfillmentErrors, quoteCommitment, quoteFulfillmentProblem } from './quote-fulfillment';

/**
 * Supplier side of the RFQ cycle (DFD O35–O38, SP12–SP13, AD26). Pure rules, no HTTP.
 * The customer side (create the request, accept a quote or ask for a revision) stays in Marwa's QuoteRequestService.
 * A supplier never edits a sent quote: a new offer is a new version, so the customer always sees what was offered.
 */

export type SupplierRfqStatus = 'awaiting-quote' | 'quoted' | 'revision-requested' | 'awarded-to-you' | 'awarded-other' | 'closed' | 'expired';

export interface QuoteDraftLine {
  itemId: string;
  offeredQuantity: number;
  unitPrice: number;
  /** Required for every offered line of a new quote (docs/QUOTE-FULFILLMENT.md). */
  kind?: 'purchase' | 'rental' | 'service' | '';
  productId?: string;
  serviceId?: string;
  packageId?: string | null;
  rentalPeriod?: { startDate: string; endDate: string } | null;
}

export interface QuoteDraft {
  lines: QuoteDraftLine[];
  terms: string;
  validUntil: string; // ISO date
  /** Service quotes: the booking details (Dana's booking contract). */
  fulfillment?: ServiceFulfillment | null;
  /** JOD, once per quote. */
  deliveryFee?: number;
  /** JOD refundable rental deposit; not part of the total. Needs a rental line. */
  deposit?: number;
}

export const MAX_TERMS = 1000;

export class SupplierQuoteValidationError extends Error {
  constructor(readonly fields: Record<string, string>) {
    super(Object.values(fields)[0]);
  }
}

type EventBookingDetails = Pick<ServiceFulfillment, 'eventType' | 'schedule' | 'guests' | 'location'>;

export function eventBookingDetails(event: EventModel, bookedLocation?: ServiceFulfillment['location']): {
  details: EventBookingDetails;
  missing: string[];
} {
  const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
  const address = text(event.venue?.address) || text(bookedLocation?.address);
  const addressWords = address.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}]+/u);
  const arabicPlaces: Readonly<Record<string, string>> = {
    عمان: 'Amman', الزرقاء: 'Zarqa', اربد: 'Irbid', إربد: 'Irbid', البلقاء: 'Balqa',
    مادبا: 'Madaba', الكرك: 'Karak', الطفيلة: 'Tafilah', معان: 'Maan', العقبة: 'Aqaba',
    جرش: 'Jerash', عجلون: 'Ajloun', المفرق: 'Mafraq',
  };
  const mentionedCities = new Set(addressWords.map((word) => Object.hasOwn(arabicPlaces, word) ? arabicPlaces[word] : GOVERNORATES.find((city) => city.toLowerCase() === word)).filter(Boolean));
  const city = mentionedCities.size === 1 ? Array.from(mentionedCities)[0] ?? '' : text(bookedLocation?.city);
  const details = {
    eventType: text(event.type),
    schedule: { date: text(event.date), startTime: text(event.startTime), endTime: text(event.endTime) },
    guests: Number.isInteger(event.attendees) && event.attendees > 0 ? event.attendees : 0,
    location: { address, city },
  };
  const missing = [
    !details.eventType && 'Event type', !details.schedule.date && 'Event date',
    !details.schedule.startTime && 'Start time', !details.schedule.endTime && 'End time',
    !details.guests && 'Guest count', !address && 'Venue address', !city && 'Venue city',
  ].filter((field): field is string => typeof field === 'string');
  return { details, missing };
}

export type LinkedEventBooking = ReturnType<typeof eventBookingDetails>;

/** Requests addressed to this company, newest first. */
export function rfqsForSupplier(requests: readonly QuoteRequest[], companyId: string): QuoteRequest[] {
  return requests
    .filter((r) => Array.isArray(r.supplierIds) && r.supplierIds.map(String).includes(String(companyId)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function myQuotes(request: QuoteRequest, companyId: string): SupplierQuote[] {
  return (request.quotes ?? []).filter((q) => String(q.companyId) === String(companyId)).sort((a, b) => a.version - b.version);
}

export function latestQuote(request: QuoteRequest, companyId: string): SupplierQuote | null {
  const mine = myQuotes(request, companyId);
  return mine.length ? mine[mine.length - 1] : null;
}

export function supplierStatus(request: QuoteRequest, companyId: string, now = Date.now()): SupplierRfqStatus {
  const accepted = request.acceptedQuoteId ? (request.quotes ?? []).find((q) => q.id === request.acceptedQuoteId) : null;
  if (request.status === 'awarded' || accepted) return accepted && String(accepted.companyId) === String(companyId) ? 'awarded-to-you' : 'awarded-other';
  if (request.status === 'closed') return 'closed';
  if (!(Date.parse(request.expiresAt) > now)) return 'expired';
  const last = latestQuote(request, companyId);
  if (!last) return 'awaiting-quote';
  return last.revisionRequest ? 'revision-requested' : 'quoted';
}

/**
 * The customer accepted this company's text-only (legacy) offer. It cannot be fulfilled or paid, so the company may issue a new
 * version; sending it reopens the request so the customer accepts the new, fulfillable version. The old version stays as history.
 */
export function mustReissue(request: QuoteRequest, companyId: string): boolean {
  const accepted = request.acceptedQuoteId ? (request.quotes ?? []).find((q) => q.id === request.acceptedQuoteId) : null;
  return !!accepted && String(accepted.companyId) === String(companyId) && !!quoteFulfillmentProblem(accepted);
}

/** Why a quote cannot be sent now, or '' when it can. */
export function canQuoteProblem(request: QuoteRequest, companyId: string, now = Date.now()): string {
  if (!rfqsForSupplier([request], companyId).length) return 'This request was not sent to your company.';
  const status = supplierStatus(request, companyId, now);
  if (status === 'awarded-to-you' && mustReissue(request, companyId)) return '';
  if (status === 'awarded-to-you' || status === 'awarded-other') return 'This request has already been awarded.';
  if (status === 'closed') return 'The customer closed this request.';
  if (status === 'expired') return 'This request has expired.';
  return '';
}

/** Checks a draft against the request. Returns field errors; empty object means valid. */
export function quoteDraftErrors(request: QuoteRequest, draft: QuoteDraft, now = Date.now()): Record<string, string> {
  const errors: Record<string, string> = {};
  const lines = draft.lines.filter((l) => l.offeredQuantity > 0);
  if (!lines.length) errors['lines'] = 'Offer at least one requested item.';
  for (const line of draft.lines) {
    const asked = request.items.find((i) => i.itemId === line.itemId);
    if (!asked) { errors['lines'] = 'An offered item is not part of the request.'; continue; }
    if (line.offeredQuantity === 0) continue;
    if (!Number.isInteger(line.offeredQuantity) || line.offeredQuantity < 1) errors[`qty-${line.itemId}`] = 'Enter a whole quantity of at least 1.';
    else if (line.offeredQuantity > asked.quantity) errors[`qty-${line.itemId}`] = 'You cannot offer more than the customer asked for.';
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) errors[`price-${line.itemId}`] = 'Enter a price of 0 or more.';
  }
  Object.assign(errors, fulfillmentErrors(draft, now));
  const terms = draft.terms.trim();
  if (!terms) errors['terms'] = 'Describe your terms (deposit, delivery, cancellation).';
  else if (terms.length > MAX_TERMS) errors['terms'] = `Terms can be at most ${MAX_TERMS} characters.`;
  const until = Date.parse(draft.validUntil);
  if (!(until > now)) errors['validUntil'] = 'The offer must be valid until a future date.';
  else if (!Number.isFinite(Date.parse(request.expiresAt)) || until > Date.parse(request.expiresAt)) errors['validUntil'] = 'The offer cannot be valid after the request expires.';
  return errors;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Builds the next version of this company's quote. Throws if the draft or the request state is invalid. */
export function buildSupplierQuote(request: QuoteRequest, companyId: string, draft: QuoteDraft, now = new Date()): SupplierQuote {
  const problem = canQuoteProblem(request, companyId, now.getTime());
  if (problem) throw new Error(problem);
  const errors = quoteDraftErrors(request, draft, now.getTime());
  if (Object.keys(errors).length) throw new SupplierQuoteValidationError(errors);
  const version = (latestQuote(request, companyId)?.version ?? 0) + 1;
  const items = draft.lines
    .filter((l) => l.offeredQuantity > 0)
    .map((l) => {
      const asked = request.items.find((i) => i.itemId === l.itemId)!;
      const base = { itemId: l.itemId, name: asked.name, offeredQuantity: l.offeredQuantity, unit: asked.unit, unitPrice: round(l.unitPrice), subtotal: round(l.offeredQuantity * l.unitPrice) };
      if (l.kind === 'purchase') return { ...base, kind: 'purchase' as const, productId: String(l.productId), offerMode: 'sale' as const };
      if (l.kind === 'rental') return { ...base, kind: 'rental' as const, productId: String(l.productId), offerMode: 'rent' as const, rentalPeriod: { startDate: l.rentalPeriod!.startDate, endDate: l.rentalPeriod!.endDate } };
      return { ...base, kind: 'service' as const, serviceId: String(l.serviceId), packageId: l.packageId || null };
    });
  return {
    id: `q${request.id}-${companyId}-v${version}`,
    rfqId: String(request.id),
    companyId: String(companyId),
    version,
    items,
    currency: 'JOD',
    terms: draft.terms.trim(),
    ...(draft.fulfillment ? { fulfillment: { ...draft.fulfillment, packageId: draft.fulfillment.packageId || null, ...(draft.fulfillment.notes?.trim() ? { notes: draft.fulfillment.notes.trim() } : { notes: undefined }) } } : {}),
    ...(draft.deliveryFee ? { deliveryFee: round(draft.deliveryFee) } : {}),
    ...(draft.deposit ? { deposit: round(draft.deposit) } : {}),
    revisionRequest: null,
    createdAt: now.toISOString(),
    validUntil: new Date(draft.validUntil).toISOString(),
  };
}

/** Lines plus the delivery fee (the refundable deposit is not included). */
export const quoteTotal = (q: SupplierQuote): number => quoteCommitment(q);

/** Admin overview numbers for one request. */
export function rfqSummary(request: QuoteRequest, now = Date.now()) {
  const quotes = request.quotes ?? [];
  const responders = new Set(quotes.map((q) => String(q.companyId)));
  const expired = request.status === 'open' && !(Date.parse(request.expiresAt) > now);
  return {
    invited: request.supplierIds?.length ?? 0,
    responded: responders.size,
    versions: quotes.length,
    openRevisions: quotes.filter((q) => q.revisionRequest && !quotes.some((o) => o.companyId === q.companyId && o.version > q.version)).length,
    state: request.status === 'open' && expired ? 'expired' : request.status,
  };
}
