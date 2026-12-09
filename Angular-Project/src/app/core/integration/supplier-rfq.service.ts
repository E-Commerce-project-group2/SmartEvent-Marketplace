import { listBody, listFromError } from '../data/api-read';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';
import { AuthService } from '../auth/auth.service';
import { NotificationService } from '../data/notification.service';
import { buildSupplierQuote, rfqsForSupplier } from './supplier-rfq';
import type { QuoteDraft } from './supplier-rfq';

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

  /** Re-reads the request, builds the next quote version and appends it. */
  async submitQuote(requestId: string, draft: QuoteDraft): Promise<QuoteRequest> {
    const companyId = this.myCompanyId();
    const link = `${this.url}/${encodeURIComponent(requestId)}`;
    const fresh = await firstValueFrom(this.http.get<QuoteRequest>(link));
    const current = { ...fresh, quotes: Array.isArray(fresh.quotes) ? fresh.quotes : [], supplierIds: (fresh.supplierIds ?? []).map(String) };
    const quote = buildSupplierQuote(current, companyId, draft);
    const saved = await firstValueFrom(this.http.put<QuoteRequest>(link, { quotes: [...current.quotes, quote] }));
    if (!saved?.quotes?.some((q) => q.id === quote.id)) throw new Error('The quote was not saved. Refresh and try again.');
    void this.notifications.notifyUser(
      String(current.customerId), 'event_updated',
      quote.version > 1 ? 'Revised quote received' : 'New quote received',
      `A supplier sent quote version ${quote.version} for your request.`,
      `/events/${current.eventId}/quotes`, { type: 'event', refId: String(current.eventId) },
    ).catch(() => false);
    return saved;
  }
}
