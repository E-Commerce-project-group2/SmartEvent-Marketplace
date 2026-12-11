import { answerConcept, shareConcept } from '../integration/concept-exchange';
import { buildBookingPayment, executionAllowed, servicePaymentProblem } from '../integration/service-payment';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { ApiError } from '../data/mock-api.service';
import { DANA_MOCK_API } from '../../members/dana/dana-mock-api';
import type { BookingRecord, BookingStatus } from '../models/booking.model';
import { filterBookingsByEvent } from './booking-event-links';
import { prepareRescheduleDecision, prepareRescheduleRequest } from './booking-reschedule-rules';
import { prepareCustomerExecutionDecision, prepareProviderExecutionUpdate } from './booking-execution-rules';
import type { BookingExecutionStatus, BookingSchedule } from '../models/booking.model';
import { deliveredShipment, OrderShipmentService } from '../../features/customer/cart/order-shipment.service';

const BOOKINGS_RESOURCE = 'api/v1/bookings';
const DISPLAYABLE_BOOKING_STATUSES = new Set<BookingStatus>(['pending', 'confirmed', 'rejected', 'completed', 'cancelled']);

function isDisplayableBooking(booking: BookingRecord): boolean {
  return DISPLAYABLE_BOOKING_STATUSES.has(booking.status)
    && typeof booking.bookingNumber === 'string' && /^BKG-\d{4}-\d+$/.test(booking.bookingNumber)
    && typeof booking.serviceSnapshot?.name === 'string' && !!booking.serviceSnapshot.name.trim()
    && typeof booking.schedule?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(booking.schedule.date)
    && typeof booking.schedule.startTime === 'string' && typeof booking.schedule.endTime === 'string'
    && Number.isFinite(booking.guests) && booking.guests > 0;
}

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly acceptedQuoteCreates = new Map<string, Promise<BookingRecord>>();
  private readonly api = inject(DANA_MOCK_API);
  private readonly auth = inject(AuthService);
  private readonly shipments = inject(OrderShipmentService);

  async list(): Promise<BookingRecord[]> {
    return this.api.list<BookingRecord>(BOOKINGS_RESOURCE);
  }

  async listByCustomer(customerId: string): Promise<BookingRecord[]> {
    return (await this.list()).filter((booking) => booking.customerId === customerId && isDisplayableBooking(booking));
  }

  async listByCompany(companyId: string): Promise<BookingRecord[]> {
    return (await this.list()).filter((booking) => booking.companyId === companyId && isDisplayableBooking(booking));
  }

  async getById(id: string): Promise<BookingRecord | null> {
    try {
      return await this.api.get<BookingRecord>(BOOKINGS_RESOURCE, id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  async requestReschedule(id: string, customerId: string, proposedSchedule: BookingSchedule): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareRescheduleRequest(current, customerId, proposedSchedule, `change-${Date.now()}`, new Date().toISOString());
    return changes ? this.updateBooking(id, changes) : null;
  }

  async respondToReschedule(id: string, companyId: string, responderUserId: string, accepted: boolean, note = ''): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareRescheduleDecision(current, companyId, accepted, responderUserId, new Date().toISOString(), note);
    return changes ? this.updateBooking(id, changes) : null;
  }

  async updateExecutionByProvider(id: string, companyId: string, providerUserId: string, status: BookingExecutionStatus, note: string, evidenceUrls: readonly string[]): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    if (!executionAllowed(current)) throw new Error('The customer has not paid this booking yet, so its execution cannot start.');
    // If a delivery was ever requested for this booking (DFD SP21), execution cannot begin until that shipment is
    // confirmed delivered - the same pull-gate RentalService.updateCompanyStatus already uses for rental delivery/return.
    // A booking that never requested delivery is unaffected (no linked shipment, so nothing to wait for).
    if ((current.execution?.status ?? 'scheduled') === 'scheduled') {
      const linked = await this.shipments.getLinked('booking', id, companyId);
      if (linked.length && !deliveredShipment(linked, 'delivery')) {
        throw new Error('Wait for the delivery provider to confirm this shipment before starting execution.');
      }
    }
    const changes = prepareProviderExecutionUpdate(current, companyId, providerUserId, status, note, evidenceUrls, new Date().toISOString());
    return changes ? this.updateBooking(id, changes) : null;
  }

  async decideExecutionByCustomer(id: string, customerId: string, decision: 'confirm' | 'dispute', note = ''): Promise<BookingRecord | null> {
    const current = await this.getById(id);
    if (!current) return null;
    const changes = prepareCustomerExecutionDecision(current, customerId, decision, note, new Date().toISOString());
    return changes ? this.updateBooking(id, changes) : null;
  }

  async getByEvent(eventId: string): Promise<BookingRecord[]> {
    if (!eventId) return [];
    try {
      const records = await this.api.list<BookingRecord>(BOOKINGS_RESOURCE, { eventId });
      return filterBookingsByEvent(records ?? [], eventId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return [];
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
    return this.api.create<BookingRecord>(BOOKINGS_RESOURCE, created);
  }

  /** Sequential and same-tab retries for an accepted quote return its existing booking. MockAPI has no atomic unique constraint. */
  async createFromAcceptedQuote(record: Omit<BookingRecord, 'id' | 'bookingNumber' | 'createdAt' | 'statusHistory'>): Promise<BookingRecord> {
    if (!record.rfqId || !record.acceptedQuoteId) throw new Error('The accepted quote references are missing.');
    const user = this.auth.user();
    if (!user || user.role !== 'customer' || String(user.id) !== String(record.customerId)) {
      throw new Error('Only the signed-in customer can book this accepted offer.');
    }
    const key = `${record.customerId}:${record.rfqId}:${record.acceptedQuoteId}`;
    const inFlight = this.acceptedQuoteCreates.get(key);
    if (inFlight) return inFlight;

    const createOnce = async (): Promise<BookingRecord> => {
      const existing = (await this.list()).find((booking) => booking.customerId === record.customerId
        && booking.rfqId === record.rfqId && booking.acceptedQuoteId === record.acceptedQuoteId);
      if (existing) return existing;
      try {
        return await this.create(record);
      } catch (error) {
        // A timed-out POST may have reached MockAPI. Check before allowing a retry to create a duplicate.
        const saved = (await this.list()).find((booking) => booking.customerId === record.customerId
          && booking.rfqId === record.rfqId && booking.acceptedQuoteId === record.acceptedQuoteId);
        if (saved) return saved;
        throw error;
      }
    };
    const pending = createOnce();
    this.acceptedQuoteCreates.set(key, pending);
    try {
      return await pending;
    } finally {
      if (this.acceptedQuoteCreates.get(key) === pending) this.acceptedQuoteCreates.delete(key);
    }
  }

  async updateStatus(id: string, status: BookingStatus, byUserId: string, note = ''): Promise<BookingRecord | null> {
    try {
      const current = await this.api.get<BookingRecord>(BOOKINGS_RESOURCE, id);
      if (!current) return null;
      if (current.status === status) return null;
      if ((status === 'confirmed' || status === 'rejected') && current.status !== 'pending') return null;
      return await this.api.update<BookingRecord>(BOOKINGS_RESOURCE, id, {
        ...current,
        status,
        statusHistory: [...(current.statusHistory ?? []), { status, at: new Date().toISOString(), byUserId, note }],
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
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
    const saved = await this.updateBooking(id, {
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
    const saved = await this.updateBooking(id, { concepts: r.concepts });
    if (!saved) throw new Error('Booking not found for your company.');
    return saved;
  }

  /** SP38: the customer approves the latest concept or asks for a revision. */
  async answerConcept(id: string, customerId: string, decision: 'approve' | 'revise', note: string): Promise<BookingRecord> {
    const current = await this.getById(id);
    if (!current || String(current.customerId) !== String(customerId)) throw new Error('Booking not found for your account.');
    const r = answerConcept(current.concepts, decision, note, new Date().toISOString());
    if (r.problem) throw new Error(r.problem);
    const saved = await this.updateBooking(id, { concepts: r.concepts });
    if (!saved) throw new Error('Booking not found for your account.');
    return saved;
  }

  /** Saves the category steps list (core/integration/category-milestones.ts validates it before this call). */
  async saveMilestones(id: string, milestones: readonly { code: string; doneAt: string; byUserId: string; note: string }[]): Promise<BookingRecord | null> {
    return this.updateBooking(id, { milestones: [...milestones] } as Partial<BookingRecord>);
  }

  private async updateBooking(id: string, changes: Partial<BookingRecord>): Promise<BookingRecord | null> {
    try {
      const current = await this.api.get<BookingRecord>(BOOKINGS_RESOURCE, id);
      return current ? await this.api.update<BookingRecord>(BOOKINGS_RESOURCE, id, { ...current, ...changes }) : null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }
}
