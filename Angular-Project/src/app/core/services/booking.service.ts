import { answerConcept, shareConcept } from '../integration/concept-exchange';
import { buildBookingPayment, executionAllowed, servicePaymentProblem } from '../integration/service-payment';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { firstValueFrom } from 'rxjs';
import type { BookingRecord, BookingStatus } from '../models/booking.model';
import { filterBookingsByEvent } from './booking-event-links';
import { prepareRescheduleDecision, prepareRescheduleRequest } from './booking-reschedule-rules';
import { prepareCustomerExecutionDecision, prepareProviderExecutionUpdate } from './booking-execution-rules';
import type { BookingExecutionStatus, BookingSchedule } from '../models/booking.model';

const BOOKINGS_URL = 'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/bookings';

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async list(): Promise<BookingRecord[]> {
    return (await firstValueFrom(this.http.get<BookingRecord[]>(BOOKINGS_URL))) ?? [];
  }

  async listByCustomer(customerId: string): Promise<BookingRecord[]> {
    return (await this.list()).filter((booking) => booking.customerId === customerId);
  }

  async listByCompany(companyId: string): Promise<BookingRecord[]> {
    return (await this.list()).filter((booking) => booking.companyId === companyId);
  }

  async getById(id: string): Promise<BookingRecord | null> {
    try {
      return await firstValueFrom(this.http.get<BookingRecord>(`${BOOKINGS_URL}/${encodeURIComponent(id)}`));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }

  async requestReschedule(id: string, customerId: string, proposedSchedule: BookingSchedule): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareRescheduleRequest(current, customerId, proposedSchedule, `change-${Date.now()}`, new Date().toISOString());
    return changes ? this.patchBooking(id, changes) : null;
  }

  async respondToReschedule(id: string, companyId: string, responderUserId: string, accepted: boolean, note = ''): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareRescheduleDecision(current, companyId, accepted, responderUserId, new Date().toISOString(), note);
    return changes ? this.patchBooking(id, changes) : null;
  }

  async updateExecutionByProvider(id: string, companyId: string, providerUserId: string, status: BookingExecutionStatus, note: string, evidenceUrls: readonly string[]): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    if (!executionAllowed(current)) throw new Error('The customer has not paid this booking yet, so its execution cannot start.');
    const changes = prepareProviderExecutionUpdate(current, companyId, providerUserId, status, note, evidenceUrls, new Date().toISOString());
    return changes ? this.patchBooking(id, changes) : null;
  }

  async decideExecutionByCustomer(id: string, customerId: string, decision: 'confirm' | 'dispute', note = ''): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareCustomerExecutionDecision(current, customerId, decision, note, new Date().toISOString());
    return changes ? this.patchBooking(id, changes) : null;
  }

  async getByEvent(eventId: string): Promise<BookingRecord[]> {
    if (!eventId) return [];
    try {
      const records = await firstValueFrom(this.http.get<BookingRecord[]>(BOOKINGS_URL, { params: { eventId } }));
      return filterBookingsByEvent(records ?? [], eventId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async create(record: Omit<BookingRecord, 'id' | 'bookingNumber' | 'createdAt' | 'statusHistory'>): Promise<BookingRecord> {
    // Only the signed-in customer places a transaction for themself (company, provider and admin accounts cannot buy). Client-side check only.
    const user = this.auth.user();
    if (!user || user.role !== 'customer' || String(user.id) !== String((record as { customerId?: unknown }).customerId ?? '')) {
      throw new Error('Only the signed-in customer can do this.');
    }
    const now = new Date().toISOString();
    const created: Omit<BookingRecord, 'id'> = {
      paymentRequired: true, // Decision 10: paid through the mock payment after the provider accepts
      ...record,
      bookingNumber: `BKG-${new Date().getFullYear()}-${Date.now()}`,
      createdAt: now,
      statusHistory: [{ status: record.status, at: now, byUserId: record.customerId, note: '' }],
    };
    return firstValueFrom(this.http.post<BookingRecord>(BOOKINGS_URL, created));
  }

  async updateStatus(id: string, status: BookingStatus, byUserId: string, note = ''): Promise<BookingRecord | null> {
    const encodedId = encodeURIComponent(id);
    try {
      const current = await firstValueFrom(this.http.get<BookingRecord>(`${BOOKINGS_URL}/${encodedId}`));
      if (current.status === status) return null;
      if ((status === 'confirmed' || status === 'rejected') && current.status !== 'pending') return null;
      return await firstValueFrom(this.http.patch<BookingRecord>(`${BOOKINGS_URL}/${encodedId}`, {
        status,
        statusHistory: [...(current.statusHistory ?? []), { status, at: new Date().toISOString(), byUserId, note }],
      }));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }

  /**
   * Decision 10: the customer pays an accepted booking (mock). The booking is re-read and the confirmed total must match the service
   * price plus the customer's delivery charge. MockAPI cannot make this atomic: a second tab paying at the same moment is stopped by
   * the re-read, not by the server.
   */
  async payByCustomer(id: string, customerId: string, method: string, deliveryCharge: number | null, confirmedTotal: number): Promise<BookingRecord> {
    const current = await this.getById(id);
    const problem = servicePaymentProblem(current, customerId, deliveryCharge, confirmedTotal);
    if (problem) throw new Error(problem);
    const at = new Date().toISOString();
    const payment = buildBookingPayment(current!, method, deliveryCharge!, at);
    const saved = await this.patchBooking(id, {
      payment, paymentId: payment.transactionRef, checkoutId: payment.checkoutId,
      statusHistory: [...(current!.statusHistory ?? []), { status: current!.status, at, byUserId: customerId, note: 'Paid (mock payment)' }],
    });
    if (!saved) throw new Error('Booking not found for your account.');
    return saved;
  }

  /** SP38: the provider of this booking shares a design concept version. */
  async shareConcept(id: string, companyId: string, providerUserId: string, description: string, imageUrl: string): Promise<BookingRecord> {
    const current = await this.getById(id);
    if (!current || String(current.companyId) !== String(companyId)) throw new Error('Booking not found for your company.');
    const r = shareConcept(current.concepts, current.status, description, imageUrl, providerUserId, new Date().toISOString());
    if (r.problem) throw new Error(r.problem);
    const saved = await this.patchBooking(id, { concepts: r.concepts });
    if (!saved) throw new Error('Booking not found for your company.');
    return saved;
  }

  /** SP38: the customer approves the latest concept or asks for a revision. */
  async answerConcept(id: string, customerId: string, decision: 'approve' | 'revise', note: string): Promise<BookingRecord> {
    const current = await this.getById(id);
    if (!current || String(current.customerId) !== String(customerId)) throw new Error('Booking not found for your account.');
    const r = answerConcept(current.concepts, decision, note, new Date().toISOString());
    if (r.problem) throw new Error(r.problem);
    const saved = await this.patchBooking(id, { concepts: r.concepts });
    if (!saved) throw new Error('Booking not found for your account.');
    return saved;
  }

  /** Saves the category steps list (core/integration/category-milestones.ts validates it before this call). */
  async saveMilestones(id: string, milestones: readonly { code: string; doneAt: string; byUserId: string; note: string }[]): Promise<BookingRecord | null> {
    return this.patchBooking(id, { milestones: [...milestones] } as Partial<BookingRecord>);
  }

  private async patchBooking(id: string, changes: Partial<BookingRecord>): Promise<BookingRecord | null> {
    try {
      return await firstValueFrom(this.http.patch<BookingRecord>(`${BOOKINGS_URL}/${encodeURIComponent(id)}`, changes));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}
