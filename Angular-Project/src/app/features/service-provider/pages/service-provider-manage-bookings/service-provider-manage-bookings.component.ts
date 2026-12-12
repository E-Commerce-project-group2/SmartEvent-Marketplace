import { latestConcept } from '../../../../core/integration/concept-exchange';
import { feasibilityRequestOf, feasible, providerFeasibility } from '../../../../core/integration/provider-feasibility';
import type { FeasibilityCheck } from '../../../../core/integration/provider-feasibility';
import { paymentStage } from '../../../../core/integration/service-payment';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthorizationService } from '../../../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../../core/auth/authorization.models';
import { BookingService } from '../../../../core/services/booking.service';
import { UserService } from '../../../../core/data/user.service';
import { BookingAvailabilityService } from '../../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import { NotificationService } from '../../../../core/data/notification.service';
import { DanaServiceAiService } from '../../../../members/dana/services/dana-service-ai.service';
import type { LogisticsAdvice } from '../../../../members/dana/services/dana-service-ai.service';
import type { BookingRecord, BookingStatus } from '../../../../core/models/booking.model';
import type { BookingExecutionStatus } from '../../../../core/models/booking.model';
import { bookingTrackingSteps } from '../../../../core/services/tracking-steps';
import type { TrackingStep } from '../../../../core/services/tracking-steps';
import { formatTimeForDisplay } from '../../../../members/dana/utils/time-display';

@Component({
  selector: 'app-service-provider-manage-bookings',
  standalone: false,
  templateUrl: './service-provider-manage-bookings.component.html',
  styleUrls: ['./service-provider-manage-bookings.component.css', '../../provider-pages-theme.css', '../../provider-headings-theme.css'],
})
export class ServiceProviderManageBookingsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthorizationService);
  private readonly bookingService = inject(BookingService);
  private readonly users = inject(UserService);
  private readonly bookingAvailability = inject(BookingAvailabilityService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly notifications = inject(NotificationService);
  private readonly serviceAi = inject(DanaServiceAiService);
  bookings: BookingRecord[] = [];
  filter: BookingStatus | 'all' = 'all';
  busyId = '';
  notice = '';
  searchQuery = '';
  serviceTypeFilter: 'all' | 'venue' | 'catering' | 'service' = 'all';
  dateFrom = '';
  dateTo = '';
  customerNames: Record<string, string> = {};
  customerNamesLoading = false;
  selectedId = '';
  detailsTab: 'tracking' | 'details' | 'notes' = 'tracking';
  executionNotes: Record<string, string> = {};
  executionEvidence: Record<string, string> = {};
  logisticsBusyId = '';
  logisticsAdvice: Record<string, LogisticsAdvice> = {};
  logisticsError: Record<string, string> = {};

  isDeliveryProvider = false;

  formatTime(time: string | null | undefined): string { return formatTimeForDisplay(time); }

  async ngOnInit(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.bookings = []; this.notice = 'Your provider account is not linked to a company profile yet.'; return; }
    try {
      this.bookings = await this.bookingService.listByCompany(companyId);
      this.bookings.sort((a, b) => this.bookingCreatedTime(b) - this.bookingCreatedTime(a));
    } catch {
      this.bookings = [];
      this.notice = 'Your bookings could not be loaded. Please try again.';
      return;
    }
    void this.loadCustomerNames(this.bookings);
    // Best-effort only: a failure here must not undo the bookings load above, so it stays separate.
    try {
      this.isDeliveryProvider = (await this.authz.context()).serviceCategorySlug === DELIVERY_CATEGORY_SLUG;
    } catch {
      this.isDeliveryProvider = false;
    }
  }

  private async loadCustomerNames(bookings: readonly BookingRecord[]): Promise<void> {
    const customerIds = [...new Set(bookings.map((booking) => booking.customerId).filter(Boolean))];
    if (!customerIds.length) return;
    this.customerNamesLoading = true;
    const customerEntries = await Promise.all(customerIds.map(async (id) => {
      try {
        const customer = await this.users.getById(id);
        return [id, customer?.role === 'customer' ? customer.name : ''] as const;
      } catch {
        return [id, ''] as const;
      }
    }));
    this.customerNames = Object.fromEntries(customerEntries);
    this.customerNamesLoading = false;
  }

  get filtered(): BookingRecord[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.bookings.filter((item) => (this.filter === 'all' || item.status === this.filter) &&
      (this.serviceTypeFilter === 'all' || item.serviceType === this.serviceTypeFilter) &&
      (!this.dateFrom || item.schedule.date >= this.dateFrom) && (!this.dateTo || item.schedule.date <= this.dateTo) &&
      (!q || [item.serviceSnapshot.name, item.bookingNumber, item.eventType, this.customerName(item)]
        .filter(Boolean).join(' ').toLowerCase().includes(q)))
      .sort((a, b) => this.bookingCreatedTime(b) - this.bookingCreatedTime(a));
  }

  private bookingCreatedTime(booking: BookingRecord): number {
    const created = Date.parse(booking.createdAt ?? '');
    if (Number.isFinite(created)) return created;
    const eventDate = Date.parse(`${booking.schedule.date}T00:00:00`);
    return Number.isFinite(eventDate) ? eventDate : 0;
  }

  customerName(booking: BookingRecord): string {
    if (!Object.prototype.hasOwnProperty.call(this.customerNames, booking.customerId)) return this.customerNamesLoading ? 'Loading customer…' : 'Customer name unavailable';
    return this.customerNames[booking.customerId] || 'Customer name unavailable';
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.filter = 'all';
    this.serviceTypeFilter = 'all';
    this.dateFrom = '';
    this.dateTo = '';
  }

  get selected(): BookingRecord | undefined { return this.bookings.find((item) => item.id === this.selectedId); }
  countOf(status: BookingStatus | 'all'): number { return status === 'all' ? this.bookings.length : this.bookings.filter((item) => item.status === status).length; }
  openDetails(booking: BookingRecord): void { this.selectedId = booking.id; this.detailsTab = 'tracking'; }
  closeDetails(): void { this.selectedId = ''; }

  // ---- SP33: feasibility from the request's needed fields only; Decision 10: payment state ----
  readonly stage = paymentStage;
  feasibility: Record<string, { checks: FeasibilityCheck[]; verdict: string } | 'loading' | 'error'> = {};

  async checkFeasibility(booking: BookingRecord): Promise<void> {
    this.feasibility[booking.id] = 'loading';
    try {
      const service = await this.catalog.getById(booking.serviceId);
      if (!service) throw new Error('missing');
      const calendar = await this.bookingAvailability.check(service, { ...booking.schedule, guests: booking.guests }, booking.id).then((a) => a.available).catch(() => null);
      const checks = providerFeasibility(feasibilityRequestOf(booking), service as never, new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Amman' }).format(new Date()), calendar);
      this.feasibility[booking.id] = { checks, verdict: feasible(checks) };
    } catch {
      this.feasibility[booking.id] = 'error';
    }
  }

  conceptText: Record<string, string> = {};
  conceptImage: Record<string, string> = {};
  conceptError: Record<string, string> = {};
  readonly lastConcept = latestConcept;

  async shareConcept(booking: BookingRecord): Promise<void> {
    const user = this.auth.user();
    if (!user?.companyId) return;
    this.conceptError[booking.id] = '';
    try {
      const saved = await this.bookingService.shareConcept(booking.id, user.companyId, user.id, this.conceptText[booking.id] ?? '', this.conceptImage[booking.id] ?? '');
      this.bookings = this.bookings.map((b) => (b.id === saved.id ? saved : b));
      this.conceptText[booking.id] = '';
      this.conceptImage[booking.id] = '';
    } catch (e) {
      this.conceptError[booking.id] = e instanceof Error ? e.message : 'The concept could not be shared. Please try again.';
    }
  }

  feasibilityOf(id: string): { checks: FeasibilityCheck[]; verdict: string } | null {
    const f = this.feasibility[id];
    return f && f !== 'loading' && f !== 'error' ? f : null;
  }

  async update(booking: BookingRecord, status: 'confirmed' | 'rejected'): Promise<void> {
    this.busyId = booking.id;
    const userId = this.auth.user()?.id ?? booking.companyId;
    try {
      if (status === 'confirmed') {
        const service = await this.catalog.getById(booking.serviceId);
        if (!service) {
          this.notice = 'This service is no longer available, so the booking cannot be confirmed.';
          return;
        }
        const availability = await this.bookingAvailability.check(service, { ...booking.schedule, guests: booking.guests }, booking.id);
        if (!availability.available) {
          this.notice = `Cannot confirm this booking. ${availability.reason}`;
          return;
        }
      }
      const updated = await this.bookingService.updateStatus(booking.id, status, userId);
      if (!updated) {
        this.notice = 'Booking status was already updated. No notification was sent.';
        return;
      }

      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      const notificationSaved = await this.notifications.notifyBookingStatus(
        updated.customerId,
        updated.id,
        updated.serviceSnapshot?.name ?? booking.serviceSnapshot.name,
        updated.status,
        '/services/my-bookings',
      );
      const outcome = status === 'confirmed' ? 'confirmed' : 'rejected';
      this.notice = notificationSaved
        ? `Booking request ${outcome}. The customer was notified.`
        : `Booking request ${outcome}, but the notification could not be sent.`;
    } catch {
      this.notice = 'Could not update the booking status. No notification was sent.';
    } finally {
      this.busyId = '';
    }
  }

  async respondToReschedule(booking: BookingRecord, accepted: boolean): Promise<void> {
    const user = this.auth.user();
    const request = booking.rescheduleRequest;
    const companyId = user?.companyId;
    if (!user?.id || !companyId || !request || request.status !== 'pending') return;
    this.busyId = booking.id;
    try {
      if (accepted) {
        const service = await this.catalog.getById(booking.serviceId);
        if (!service) { this.notice = 'This service is no longer available, so the schedule cannot be changed.'; return; }
        const availability = await this.bookingAvailability.check(service, { ...request.proposedSchedule, guests: booking.guests }, booking.id);
        if (!availability.available) { this.notice = `Cannot accept the new schedule. ${availability.reason}`; return; }
      }
      const updated = await this.bookingService.respondToReschedule(booking.id, companyId, user.id, accepted, accepted ? '' : 'The provider could not accept the proposed schedule.');
      if (!updated) { this.notice = 'The booking changed while you were reviewing it. Refresh the requests and try again.'; return; }
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      const decision = accepted ? 'accepted' : 'declined';
      const notified = await this.notifications.notifyUser(
        updated.customerId,
        'booking_status',
        'Schedule change reviewed',
        `Your schedule change for ${updated.serviceSnapshot.name} was ${decision}.`,
        '/services/my-bookings',
        { type: 'booking', refId: updated.id },
      );
      this.notice = notified ? `Schedule change ${decision}. The customer was notified.` : `Schedule change ${decision}, but the customer notification could not be sent.`;
    } catch {
      this.notice = 'Could not review the schedule change. No notification was sent.';
    } finally {
      this.busyId = '';
    }
  }

  executionLabel(status: string | undefined): string { return status?.replaceAll('_', ' ') ?? 'scheduled'; }

  // ---- Tracking Timeline: shared with Hire Delivery and Delivery Management, see tracking-steps.ts ----
  trackingStages(booking: BookingRecord): TrackingStep[] {
    return bookingTrackingSteps(booking);
  }

  async prepareLogisticsChecklist(booking: BookingRecord): Promise<void> {
    this.logisticsBusyId = booking.id;
    this.logisticsError[booking.id] = '';
    delete this.logisticsAdvice[booking.id];
    try {
      const service = (await this.catalog.listAll()).find((item) => item.id === booking.serviceId && item.companyId === booking.companyId);
      if (!service) { this.logisticsError[booking.id] = 'The provider service details could not be verified for this booking.'; return; }
      this.logisticsAdvice[booking.id] = await this.serviceAi.logisticsChecklist(service, booking);
    } catch {
      this.logisticsError[booking.id] = 'AI is unavailable. Use your verified service details and continue with a manual checklist.';
    } finally { this.logisticsBusyId = ''; }
  }

  async updateExecution(booking: BookingRecord, status: BookingExecutionStatus): Promise<void> {
    const user = this.auth.user();
    const companyId = user?.companyId;
    if (!user?.id || !companyId || this.busyId) return;
    const evidence = (this.executionEvidence[booking.id] ?? '').split('\n').map((item) => item.trim()).filter(Boolean);
    this.busyId = booking.id;
    try {
      const updated = await this.bookingService.updateExecutionByProvider(booking.id, companyId, user.id, status, this.executionNotes[booking.id] ?? '', evidence);
      if (!updated) { this.notice = 'This execution update is not allowed for the current booking state.'; return; }
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      const notified = await this.notifications.notifyUser(
        updated.customerId, 'booking_status', 'Booking progress updated',
        status === 'awaiting_customer' ? `The provider submitted completion evidence for ${updated.serviceSnapshot.name}. Please review it.` : `${updated.serviceSnapshot.name} is now marked ${this.executionLabel(status)}.`,
        '/services/my-bookings', { type: 'booking', refId: updated.id },
      );
      this.notice = notified ? 'Execution update saved. The customer was notified.' : 'Execution update saved, but the customer notification could not be sent.';
    } catch {
      this.notice = 'Could not save the execution update. No notification was sent.';
    } finally { this.busyId = ''; }
  }

  /** Category steps saved by the milestones panel (core/integration/booking-milestones.component.ts). */
  replaceBooking(updated: BookingRecord): void {
    this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
  }
}
