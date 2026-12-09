import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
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
    const now = new Date().toISOString();
    const created: Omit<BookingRecord, 'id'> = {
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

  private async patchBooking(id: string, changes: Partial<BookingRecord>): Promise<BookingRecord | null> {
    try {
      return await firstValueFrom(this.http.patch<BookingRecord>(`${BOOKINGS_URL}/${encodeURIComponent(id)}`, changes));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}
