import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BookingService } from '../../../../../core/services/booking.service';
import { BookingAvailabilityService } from '../../../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { hasSameDuration } from '../../../../../core/services/booking-reschedule-rules';
import type { BookingRecord } from '../../../../../core/models/booking.model';

@Component({
  selector: 'app-my-bookings',
  standalone: false,
  templateUrl: './my-bookings.component.html',
  styleUrls: ['./my-bookings.component.css'],
})
export class MyBookingsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly bookingsService = inject(BookingService);
  private readonly availability = inject(BookingAvailabilityService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);
  bookings: BookingRecord[] = [];
  loading = true;
  error = '';
  cancellingId = '';
  reschedulingId = '';
  rescheduleBusyId = '';
  notice = '';
  rescheduleError = '';
  executionBusyId = '';
  executionError = '';
  executionNotes: Record<string, string> = {};
  rescheduleDraft = { date: '', startTime: '', endTime: '' };
  readonly minDate = this.toLocalDate(new Date());

  async ngOnInit(): Promise<void> { await this.loadBookings(); }

  async loadBookings(): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId) { this.error = 'Sign in to view your bookings.'; this.loading = false; return; }
    try {
      this.bookings = await this.bookingsService.listByCustomer(customerId);
      this.bookings.sort((a, b) => b.schedule.date.localeCompare(a.schedule.date));
    } catch {
      this.error = 'Could not load bookings. Please try again.';
    } finally { this.loading = false; }
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected', completed: 'Completed', cancelled: 'Cancelled' };
    return labels[status] ?? status;
  }

  beginReschedule(booking: BookingRecord): void {
    this.reschedulingId = booking.id;
    this.rescheduleDraft = { ...booking.schedule };
    this.rescheduleError = '';
  }

  async submitReschedule(booking: BookingRecord): Promise<void> {
    const user = this.auth.user();
    if (!user?.id || this.rescheduleBusyId) return;
    this.rescheduleBusyId = booking.id;
    this.rescheduleError = '';
    try {
      const service = await this.catalog.getById(booking.serviceId);
      if (!service) { this.rescheduleError = 'This service is no longer available for schedule changes.'; return; }
      if (service.pricing.model === 'per_hour' && !hasSameDuration(booking.schedule, this.rescheduleDraft)) {
        this.rescheduleError = 'Keep the same duration. A duration change needs a new price agreement.';
        return;
      }
      const availability = await this.availability.check(service, { ...this.rescheduleDraft, guests: booking.guests }, booking.id);
      if (!availability.available) { this.rescheduleError = availability.reason; return; }
      const updated = await this.bookingsService.requestReschedule(booking.id, user.id, this.rescheduleDraft);
      if (!updated) { this.rescheduleError = 'The booking changed while you were editing. Reload and try again.'; return; }
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      this.reschedulingId = '';
      const company = await this.companies.getById(booking.companyId).catch(() => null);
      const notified = company?.ownerUserId
        ? await this.notifications.notifyUser(company.ownerUserId, 'booking_status', 'Schedule change requested', `A new schedule was requested for ${booking.serviceSnapshot.name}.`, '/dashboard/service-provider/bookings', { type: 'booking', refId: booking.id })
        : false;
      this.notice = notified ? 'Schedule change requested. The provider was notified.' : 'Schedule change requested. The provider can review it in Booking Requests.';
    } catch {
      this.rescheduleError = 'Could not verify availability or send the schedule change. Try again.';
    } finally { this.rescheduleBusyId = ''; }
  }

  async decideExecution(booking: BookingRecord, decision: 'confirm' | 'dispute'): Promise<void> {
    const user = this.auth.user();
    if (!user?.id || this.executionBusyId) return;
    const note = this.executionNotes[booking.id] ?? '';
    if (decision === 'dispute' && !note.trim()) { this.executionError = 'Describe the issue before opening a dispute.'; return; }
    this.executionBusyId = booking.id;
    this.executionError = '';
    try {
      const updated = await this.bookingsService.decideExecutionByCustomer(booking.id, user.id, decision, note);
      if (!updated) { this.executionError = 'The booking changed before your response was saved. Refresh and try again.'; return; }
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      this.executionNotes[booking.id] = '';
      const company = await this.companies.getById(booking.companyId).catch(() => null);
      const notified = company?.ownerUserId
        ? await this.notifications.notifyUser(company.ownerUserId, 'booking_status', decision === 'confirm' ? 'Work confirmed by customer' : 'Customer reported an execution issue', `${booking.serviceSnapshot.name}: ${decision === 'confirm' ? 'the customer confirmed completion.' : 'the customer opened a dispute.'}`, '/dashboard/service-provider/bookings', { type: 'booking', refId: booking.id })
        : false;
      this.notice = notified ? 'Your response was saved and the provider was notified.' : 'Your response was saved. The provider can see it in Booking Requests.';
    } catch {
      this.executionError = 'Could not save your response. Try again.';
    } finally { this.executionBusyId = ''; }
  }

  executionLabel(status: string | undefined): string { return status?.replaceAll('_', ' ') ?? 'scheduled'; }

  async cancel(booking: BookingRecord): Promise<void> {
    this.cancellingId = booking.id;
    try {
      await this.bookingsService.updateStatus(booking.id, 'cancelled', this.auth.user()?.id ?? '', 'Cancelled by customer');
      await this.loadBookings();
    } catch { this.error = 'Could not cancel the request. Please try again.'; }
    finally { this.cancellingId = ''; }
  }

  private toLocalDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
