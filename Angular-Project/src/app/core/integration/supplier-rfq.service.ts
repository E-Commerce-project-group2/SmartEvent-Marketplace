import { listBody, listFromError } from '../data/api-read';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';
import { EventService } from '../../features/customer/events/services/event.service';
import { AuthService } from '../auth/auth.service';
import { NotificationService } from '../data/notification.service';
import { AvailabilityService } from '../../features/customer/rentals/availability.service';
import { BookingService } from '../services/booking.service';
import { ProductService } from '../services/product.service';
import { ServiceCatalogService } from '../services/service-catalog.service';
import { listingErrors } from './quote-fulfillment';
import { buildSupplierQuote, eventBookingDetails, mustReissue, rfqsForSupplier, SupplierQuoteValidationError } from './supplier-rfq';
import type { LinkedEventBooking, QuoteDraft } from './supplier-rfq';

/**
 * Supplier and admin access to the RFQ records that customers create with Marwa's QuoteRequestService (same MockAPI resource).
 * Only adds a quote version to `quotes`; it never changes the request's items, status or the customer's choice.
 * MockAPI does not enforce who may write, and read-then-write is not atomic: two suppliers sending at the same second can
 * overwrite each other's append. Re-reading right before the write narrows that window; it does not close it.
 */
@Injectable({ providedIn: 'root' })
export class SupplierRfqService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  // the catalogues are only needed when a quote is sent, so they are looked up then (the read paths stay light)
  private readonly injector = inject(Injector);
  /** Same resource as QuoteRequestService (Marwa). */
  private readonly url = 'https://6b194aa4024dcaf4a4c21338.mockapi.io/SmartEvent';

  /** R-05: an unfiltered read of the whole RFQ resource: a 404 (missing resource) or a non-array body is an error, never []. */
  private async all(): Promise<QuoteRequest[]> {
    let body: unknown;
    try {
      body = await firstValueFrom(this.http.get<QuoteRequest[]>(this.url));
    } catch (e) {
      listFromError(e instanceof HttpErrorResponse ? e.status : -1, false); // always throws for an unfiltered read
      throw new Error('Quote requests could not be loaded. Please try again.');
    }
    return listBody<QuoteRequest>(body).map((r) => ({ ...r, quotes: Array.isArray(r.quotes) ? r.quotes : [], supplierIds: (r.supplierIds ?? []).map(String) }));
  }

  private myCompanyId(): string {
    const user = this.auth.user();
    if (!user || !(user.role === 'company' || user.role === 'service_provider') || !user.companyId) throw new Error('Sign in as a company account to see quote requests.');
    return String(user.companyId);
  }

  async forMyCompany(): Promise<{ companyId: string; requests: QuoteRequest[] }> {
    const companyId = this.myCompanyId();
    return { companyId, requests: rfqsForSupplier(await this.all(), companyId) };
  }

  async allForAdmin(): Promise<QuoteRequest[]> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can see all quote requests.');
    return (await this.all()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  /** Load only the booking fields needed to quote an RFQ addressed to this supplier. */
  async linkedEvent(request: QuoteRequest): Promise<LinkedEventBooking> {
    const companyId = this.myCompanyId();
    if (!rfqsForSupplier([request], companyId).length || !String(request.eventId ?? '').trim()) {
      throw new Error('No event is linked to this quote request.');
    }
    const event = await firstValueFrom(this.injector.get(EventService).getEvent(String(request.eventId)));
    if (!event || String(event.id) !== String(request.eventId)) throw new Error('The linked event is unavailable.');

    const venue = event.venue;
    const booked = venue?.mode === 'booked' && venue.bookingId
      ? await this.injector.get(BookingService).getById(String(venue.bookingId)).catch(() => null)
      : null;
    return eventBookingDetails(event, booked?.location);
  }

  /** Reads the listings the draft points at and refuses another company's listing, a missing package, no stock or a busy slot. */
  private async assertListings(companyId: string, draft: QuoteDraft): Promise<void> {
    const productsApi = this.injector.get(ProductService);
    const servicesApi = this.injector.get(ServiceCatalogService);
    const bookingsApi = this.injector.get(BookingService);
    const availability = this.injector.get(AvailabilityService);
    const offered = draft.lines.filter((l) => l.offeredQuantity > 0);
    const needsProducts = offered.some((l) => l.kind === 'purchase' || l.kind === 'rental');
    const needsServices = offered.some((l) => l.kind === 'service');
    const [products, services, bookings] = await Promise.all([
      needsProducts ? productsApi.list() : [],
      needsServices ? servicesApi.listAll() : [],
      needsServices ? bookingsApi.list() : [],
    ]);
    const free = new Map<string, boolean>();
    for (const l of offered.filter((x) => x.kind === 'rental' && x.productId && x.rentalPeriod)) {
      free.set(`${l.productId}|${l.rentalPeriod!.startDate}|${l.rentalPeriod!.endDate}|${l.offeredQuantity}`, await availability.isAvailable(String(l.productId), l.rentalPeriod!.startDate, l.rentalPeriod!.endDate, l.offeredQuantity));
    }
    const errors = listingErrors(draft, companyId, { products, services, bookings, rentalFree: (id, a, b, q) => free.get(`${id}|${a}|${b}|${q}`) === true });
    if (Object.keys(errors).length) throw new SupplierQuoteValidationError(errors);
  }

  /** Re-reads the request, builds the next quote version and appends it. */
  async submitQuote(requestId: string, draft: QuoteDraft): Promise<QuoteRequest> {
    const companyId = this.myCompanyId();
    const link = `${this.url}/${encodeURIComponent(requestId)}`;
    const fresh = await firstValueFrom(this.http.get<QuoteRequest>(link));
    const current = { ...fresh, quotes: Array.isArray(fresh.quotes) ? fresh.quotes : [], supplierIds: (fresh.supplierIds ?? []).map(String) };
    const quote = buildSupplierQuote(current, companyId, draft);
    if (quote.fulfillment) {
      const latest = await this.linkedEvent(current).catch(() => null);
      const { eventType, schedule, guests, location } = quote.fulfillment;
      const event = latest?.details;
      if (!latest || !event || latest.missing.length || event.eventType !== eventType || event.guests !== guests
          || event.schedule.date !== schedule.date || event.schedule.startTime !== schedule.startTime
          || event.schedule.endTime !== schedule.endTime || event.location.address !== location.address
          || event.location.city !== location.city) {
        throw new SupplierQuoteValidationError({ eventChanged: 'The linked event is unavailable or its booking details have changed. Refresh the event details and try again.' });
      }
    }
    await this.assertListings(companyId, draft);
    // a text-only offer the customer already accepted cannot be paid: the new version reopens the request for a new acceptance
    const reopen = mustReissue(current, companyId);
    const saved = await firstValueFrom(this.http.put<QuoteRequest>(link, { quotes: [...current.quotes, quote], ...(reopen ? { status: 'open', acceptedQuoteId: null } : {}) }));
    if (!saved?.quotes?.some((q) => q.id === quote.id)) throw new Error('The quote was not saved. Refresh and try again.');
    void this.notifications.notifyUser(
      String(current.customerId), 'event_updated',
      reopen ? 'New offer to accept' : quote.version > 1 ? 'Revised quote received' : 'New quote received',
      reopen ? 'The offer you accepted had no booking details. The supplier sent a new version: please review and accept it.' : `A supplier sent quote version ${quote.version} for your request.`,
      `/events/${current.eventId}/quotes`, { type: 'event', refId: String(current.eventId) },
    ).catch(() => false);
    return saved;
  }
}
