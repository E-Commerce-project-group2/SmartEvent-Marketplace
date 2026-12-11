import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map, of, switchMap, throwError } from 'rxjs';
import { quoteFulfillmentProblem } from '../../../../core/integration/quote-fulfillment';
import type { QuoteRequest, SupplierQuote } from '../models/quote-request.model';

@Injectable({ providedIn: 'root' })
export class QuoteRequestService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://6b194aa4024dcaf4a4c21338.mockapi.io/SmartEvent';

  list(eventId: string, customerId: string) {
    return this.http.get<QuoteRequest[]>(this.apiUrl, { params: { eventId, customerId } }).pipe(
      map(requests => requests.filter(request => request.eventId === eventId && request.customerId === customerId)),
      catchError(error => error instanceof HttpErrorResponse && error.status === 404 ? of([]) : throwError(() => error)),
    );
  }

  create(request: Omit<QuoteRequest, 'id'>) {
    return this.http.post<QuoteRequest>(this.apiUrl, request);
  }

  canRespond(request: QuoteRequest, quote: SupplierQuote): boolean {
    if (request.status !== 'open' || request.acceptedQuoteId ||
        !(Date.parse(request.expiresAt) > Date.now()) || !(Date.parse(quote.validUntil) > Date.now())) return false;

    if (quote.rfqId !== request.id || !request.supplierIds.includes(quote.companyId) ||
        !Number.isInteger(quote.version) || quote.version < 1 || quote.currency !== 'JOD' ||
        !quote.items?.length || quote.items.some(item =>
          !request.items.some(requested => requested.itemId === item.itemId) ||
          !Number.isInteger(item.offeredQuantity) || item.offeredQuantity < 1 ||
          !Number.isFinite(item.unitPrice) || item.unitPrice < 0)) return false;

    return !quote.revisionRequest && !request.quotes.some(other =>
      other.companyId === quote.companyId && other.id !== quote.id && other.version >= quote.version);
  }

  /** '' when this offer can be accepted, otherwise why not (used to explain a disabled Accept). */
  acceptProblem(quote: SupplierQuote): string {
    return quoteFulfillmentProblem(quote);
  }

  respond(eventId: string, customerId: string, requestId: string, quoteId: string, message: string | null) {
    const url = this.apiUrl + '/' + encodeURIComponent(requestId);
    return this.http.get<QuoteRequest>(url).pipe(switchMap(request => {
      const quote = request.quotes?.find(item => item.id === quoteId);
      if (request.customerId !== customerId || request.eventId !== eventId ||
          !quote || !this.canRespond(request, quote)) {
        return throwError(() => new Error('This offer has changed or expired. Refresh the requests and try again.'));
      }

      if (message === null) {
        // a text-only (legacy) offer is readable but cannot be accepted: the supplier must send a fulfillable new version first
        const problem = quoteFulfillmentProblem(quote);
        if (problem) return throwError(() => new Error(problem));
        const items = quote.items.map(item => ({
          ...item,
          subtotal: Math.round(item.offeredQuantity * item.unitPrice * 1000) / 1000,
        }));
        const quotes = request.quotes.map(item => item.id === quote.id ? { ...item, items } : item);
        return this.http.put<QuoteRequest>(url, { status: 'awarded', acceptedQuoteId: quote.id, quotes });
      }

      const note = message.trim();
      if (!note || note.length > 500) {
        return throwError(() => new Error('Enter a revision message of up to 500 characters.'));
      }

      const revisionRequest = { requestedBy: customerId, message: note, requestedAt: new Date().toISOString() };
      const quotes = request.quotes.map(item => item.id === quote.id ? { ...item, revisionRequest } : item);
      return this.http.put<QuoteRequest>(url, { quotes });
    }));
  }
}
