import { latestConcept } from '../../../../../core/integration/concept-exchange';
import { DeliveryCycleService } from '../../../../../core/integration/delivery-cycle.service';
import { amountDue, paymentStage } from '../../../../../core/integration/service-payment';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BookingService } from '../../../../../core/services/booking.service';
import { BookingAvailabilityService } from '../../../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { DeliveryApiService } from '../../../../../members/dana/delivery/delivery-api.service';
import { hasSameDuration } from '../../../../../core/services/booking-reschedule-rules';
import type { BookingRecord } from '../../../../../core/models/booking.model';
import type { DeliveryShipment } from '../../../../../members/dana/delivery/delivery-rules';
import { formatTimeForDisplay } from '../../../../../members/dana/utils/time-display';

@Component({
  selector: 'app-my-bookings',
  standalone: false,
  templateUrl: './my-bookings.component.html',
  styleUrls: ['./my-bookings.component.css'],
})
export class MyBookingsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly bookingsService = inject(BookingService);
  private readonly availability = inject(BookingAvailabilityService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);
  private readonly deliveryApi = inject(DeliveryApiService);
  bookings: BookingRecord[] = [];
  shipmentTracking: Record<string, DeliveryShipment[]> = {};
  shipmentLoading: Record<string, boolean> = {};
  shipmentErrors: Record<string, string> = {};
  searchTerm = '';
  statusFilter = 'all';
  dateFrom = '';
  dateTo = '';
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
      this.bookings.sort((a, b) => this.bookingCreatedTime(b) - this.bookingCreatedTime(a));
      this.shipmentTracking = {};
      this.shipmentLoading = {};
      this.shipmentErrors = {};
      for (const booking of this.bookings) {
        if (booking.serviceType !== 'venue') void this.loadShipmentTracking(booking);
      }
    } catch {
      this.error = 'Could not load bookings. Please try again.';
    } finally { this.loading = false; }
  }

  get filteredBookings(): BookingRecord[] {
    const query = this.searchTerm.trim().toLocaleLowerCase();
    return this.bookings.filter((booking) => {
      if (this.statusFilter !== 'all' && booking.status !== this.statusFilter) return false;
      if (this.dateFrom && booking.schedule.date < this.dateFrom) return false;
      if (this.dateTo && booking.schedule.date > this.dateTo) return false;
      if (!query) return true;
      const searchable = [
        booking.bookingNumber,
        booking.serviceSnapshot.name,
        booking.eventType,
        booking.location.address,
        booking.location.city,
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return searchable.includes(query);
    });
  }

  private bookingCreatedTime(booking: BookingRecord): number {
    const created = Date.parse(booking.createdAt ?? '');
    if (Number.isFinite(created)) return created;
    const scheduled = Date.parse(`${booking.schedule.date}T00:00:00`);
    return Number.isFinite(scheduled) ? scheduled : 0;
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.statusFilter = 'all';
    this.dateFrom = '';
    this.dateTo = '';
  }

  async loadShipmentTracking(booking: BookingRecord): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId || booking.serviceType === 'venue') return;
    this.shipmentLoading[booking.id] = true;
    this.shipmentErrors[booking.id] = '';
    try {
      const shipments = await this.deliveryApi.listForCustomerBooking(booking.id, String(customerId), String(booking.companyId));
      if (String(this.auth.user()?.id) === String(customerId)) this.shipmentTracking[booking.id] = shipments;
    } catch {
      this.shipmentErrors[booking.id] = 'Shipment status could not be loaded. Try again.';
    } finally {
      this.shipmentLoading[booking.id] = false;
    }
  }

  shipmentHistory(shipment: DeliveryShipment) {
    return [...shipment.trackingHistory].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }

  trackingStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      in_transit: 'In transit',
      picked_up: 'Picked up',
    };
    const label = labels[status] ?? status.replace(/_/g, ' ');
    return label ? label[0].toLocaleUpperCase() + label.slice(1) : '';
  }

  hasUsefulTrackingText(value?: string | null): boolean {
    return (value?.trim().length ?? 0) >= 3;
  }

  // ---- Decision 10: pay an accepted booking (mock payment), after accepting the booking terms ----
  private readonly delivery = inject(DeliveryCycleService);
  readonly stage = paymentStage;
  payingId = '';
  payQuote: { id: string; delivery: number | null; due: number | null } | null = null;
  payAccepted = false;
  payError = '';
  payBusy = false;

  quoteDeliveryFee(booking: BookingRecord): number {
    if (!booking.rfqId || !booking.acceptedQuoteId) return 0;
    return Math.round((booking.pricing.extras ?? []).reduce((sum, item) =>
      sum + (item.name.trim().toLowerCase() === 'delivery' && Number.isFinite(item.price) ? item.price : 0), 0) * 1000) / 1000;
  }

  hasAcceptedQuoteDeliveryFee(booking: BookingRecord): boolean {
    return !!booking.rfqId && !!booking.acceptedQuoteId && this.quoteDeliveryFee(booking) > 0;
  }

  async preparePayment(booking: BookingRecord): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId) return;
    this.payingId = booking.id;
    this.payAccepted = false;
    this.payError = '';
    this.payQuote = null;
    try {
      // A delivery fee already committed in an accepted quote is included in pricing.total.
      // Do not add the same fee again from the shipment flow.
      const charge = this.hasAcceptedQuoteDeliveryFee(booking)
        ? 0
        : await this.delivery.bookingChargeForCustomer(booking.id, customerId);
      this.payQuote = { id: booking.id, delivery: charge, due: amountDue(booking, charge) };
    } catch {
      this.payError = 'The delivery fee could not be read. Please try again.';
    }
  }

  async pay(booking: BookingRecord): Promise<void> {
    const q = this.payQuote;
    if (!this.auth.user()?.id || !q || q.id !== booking.id || q.due === null || !this.payAccepted || this.payBusy) return;
    this.payBusy = true;
    this.payError = '';
    try {
      const opened = await this.router.navigate(['/cart/payment'], { queryParams: { bookingId: booking.id } });
      if (!opened) this.payError = 'Could not open PayPal. Your booking has not been charged.';
    } catch (e) {
      this.payError = e instanceof Error ? e.message : 'Could not open PayPal. Your booking has not been charged.';
    } finally {
      this.payBusy = false;
    }
  }

  conceptNote: Record<string, string> = {};
  conceptError: Record<string, string> = {};
  readonly lastConcept = latestConcept;

  async answerConcept(booking: BookingRecord, decision: 'approve' | 'revise'): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId) return;
    this.conceptError[booking.id] = '';
    try {
      const saved = await this.bookingsService.answerConcept(booking.id, customerId, decision, this.conceptNote[booking.id] ?? '');
      this.bookings = this.bookings.map((b) => (b.id === saved.id ? saved : b));
    } catch (e) {
      this.conceptError[booking.id] = e instanceof Error ? e.message : 'Your answer could not be saved. Please try again.';
    }
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = { pending: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected', completed: 'Completed', cancelled: 'Cancelled' };
    return labels[status] ?? status;
  }

  formatTime(time: string | null | undefined): string { return formatTimeForDisplay(time); }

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

  async confirmExecution(booking: BookingRecord): Promise<void> {
    const user = this.auth.user();
    if (!user?.id || this.executionBusyId) return;
    const note = this.executionNotes[booking.id] ?? '';
    this.executionBusyId = booking.id;
    this.executionError = '';
    try {
      const updated = await this.bookingsService.confirmExecutionByCustomer(booking.id, user.id, note);
      if (!updated) { this.executionError = 'The booking changed before your response was saved. Refresh and try again.'; return; }
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      this.executionNotes[booking.id] = '';
      const company = await this.companies.getById(booking.companyId).catch(() => null);
      const notified = company?.ownerUserId
        ? await this.notifications.notifyUser(company.ownerUserId, 'booking_status', 'Work confirmed by customer', `${booking.serviceSnapshot.name}: the customer confirmed completion.`, '/dashboard/service-provider/bookings', { type: 'booking', refId: booking.id })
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

  /** Category steps saved by the milestones panel (core/integration/booking-milestones.component.ts). */
  replaceBooking(updated: BookingRecord): void {
    this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
  }
}
