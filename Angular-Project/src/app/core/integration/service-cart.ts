import type { BookingRecord } from '../models/booking.model';
import type { ServiceRecord } from '../models/service.model';

/**
 * CART-07: service, venue and catering lines in the customer's cart. They live in `cart.services`, next to the equipment `items`, so the
 * equipment code is untouched. Decision 10 (BUSINESS-RULES.md): bookings are "request only", so checking out a service line sends a
 * booking REQUEST (status pending, no payment); the provider confirms price and date.
 */
export interface CartServiceLine {
  lineId: string;
  serviceId: string;
  companyId: string;
  categoryId: string;
  serviceType: ServiceRecord['serviceType'];
  packageId: string | null;
  menuItemIds: string[];
  eventType: string;
  schedule: { date: string; startTime: string; endTime: string };
  guests: number;
  location: { address: string; city: string };
  notes: string;
  eventId: string | null;
  /** Estimated total when added (JOD). The provider confirms the final price. */
  estimatedTotalAtAdd: number;
  addedAt: string;
}

export type ServiceLineInput = Omit<CartServiceLine, 'lineId' | 'companyId' | 'categoryId' | 'serviceType' | 'estimatedTotalAtAdd' | 'addedAt'>;

const minutes = (t: string) => {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

export function durationHours(schedule: CartServiceLine['schedule']): number {
  return Math.max(0, (minutes(schedule.endTime) - minutes(schedule.startTime)) / 60);
}

/** Same pricing as the booking request form (Dana): package price (per guest for per-person services), else the service price model. */
export function serviceEstimate(service: ServiceRecord, line: Pick<ServiceLineInput, 'packageId' | 'guests' | 'schedule'>): number {
  const pkg = line.packageId ? service.packages.find((p) => p.id === line.packageId) : undefined;
  let total: number;
  if (pkg) total = service.pricing.model === 'per_person' ? pkg.price * line.guests : pkg.price;
  else if (service.pricing.model === 'per_person') total = service.pricing.amount * line.guests;
  else if (service.pricing.model === 'per_hour') total = service.pricing.amount * durationHours(line.schedule);
  else total = service.pricing.amount;
  return Math.round(total * 1000) / 1000;
}

export const guestLimits = (s: ServiceRecord) => ({ min: s.catering?.minGuests ?? s.venue?.capacity.min ?? 1, max: s.catering?.maxGuests ?? s.venue?.capacity.max ?? null });

/** Everything that can be checked without the API. `today` is YYYY-MM-DD in Jordan. */
export function serviceLineProblem(input: ServiceLineInput, service: ServiceRecord | null, companyStatus: string | null, today: string): string {
  if (!service || service.status !== 'published') return 'This service is not available.';
  if (companyStatus !== 'approved') return 'The provider of this service is not approved right now.';
  if (input.packageId && !service.packages.some((p) => p.id === input.packageId)) return 'The chosen package no longer exists.';
  const menuIds = new Set((service.catering?.menu ?? []).map((m) => m.id));
  if (input.menuItemIds.some((id) => !menuIds.has(id))) return 'A chosen menu item no longer exists.';
  if (!input.eventType.trim() || input.eventType.length > 80) return 'Enter the event type.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.schedule.date) || input.schedule.date < today) return 'Choose an event date from today on.';
  if (!(durationHours(input.schedule) > 0)) return 'The end time must be after the start time.';
  const { min, max } = guestLimits(service);
  if (!Number.isSafeInteger(input.guests) || input.guests < min || (max !== null && input.guests > max)) return max === null ? `At least ${min} guest(s).` : `Choose ${min} to ${max} guests.`;
  if (!input.location.address.trim() || !input.location.city.trim()) return 'Enter the event address and city.';
  if (input.notes.length > 800) return 'Additional requirements can have up to 800 characters.';
  if (!(serviceEstimate(service, input) > 0)) return 'This service has no valid price.';
  return '';
}

export function toServiceLine(input: ServiceLineInput, service: ServiceRecord, lineId: string, at: string): CartServiceLine {
  return {
    ...input, lineId, companyId: service.companyId, categoryId: service.categoryId, serviceType: service.serviceType,
    eventType: input.eventType.trim(), notes: input.notes.trim(), menuItemIds: [...input.menuItemIds],
    location: { address: input.location.address.trim(), city: input.location.city.trim() },
    estimatedTotalAtAdd: serviceEstimate(service, input), addedAt: at,
  };
}

/** The booking request body, built from the CURRENT service (price and names re-read), never from the stored estimate. */
export function toBookingRequest(line: CartServiceLine, service: ServiceRecord, customerId: string, checkoutId: string | null = null): Omit<BookingRecord, 'id' | 'bookingNumber' | 'createdAt' | 'statusHistory'> {
  const pkg = line.packageId ? service.packages.find((p) => p.id === line.packageId) : undefined;
  const total = serviceEstimate(service, line);
  return {
    customerId, companyId: service.companyId, serviceId: service.id, serviceType: service.serviceType, serviceSnapshot: { name: service.name },
    eventType: line.eventType, ...(line.eventId ? { eventId: line.eventId } : {}),
    schedule: { ...line.schedule }, guests: line.guests,
    package: pkg ? { id: pkg.id, name: pkg.name } : { id: '', name: 'No package' },
    menuSelection: (service.catering?.menu ?? []).filter((m) => line.menuItemIds.includes(m.id)).map((m) => ({ menuItemId: m.id, name: m.name, pricePerPerson: m.pricePerPerson })),
    location: { ...line.location }, notes: line.notes,
    pricing: { base: total, extras: [], total, currency: service.pricing.currency },
    status: 'pending', paymentId: null, ...(checkoutId ? { checkoutId } : {}),
  } as Omit<BookingRecord, 'id' | 'bookingNumber' | 'createdAt' | 'statusHistory'>;
}

/** A pending or confirmed booking for the same service, day and times already exists: do not send it twice. */
export function alreadyRequested(line: CartServiceLine, customerId: string, bookings: readonly BookingRecord[]): boolean {
  return bookings.some((b) => b.customerId === customerId && b.serviceId === line.serviceId && b.schedule?.date === line.schedule.date
    && b.schedule?.startTime === line.schedule.startTime && b.schedule?.endTime === line.schedule.endTime && !['cancelled', 'rejected'].includes(b.status));
}

export function isServiceLine(v: unknown): v is CartServiceLine {
  const l = v as CartServiceLine;
  return !!l && typeof l.lineId === 'string' && typeof l.serviceId === 'string' && !!l.schedule && typeof l.schedule.date === 'string' && Number.isSafeInteger(l.guests);
}
