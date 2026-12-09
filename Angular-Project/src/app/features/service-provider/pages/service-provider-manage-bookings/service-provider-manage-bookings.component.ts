import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { BookingService } from '../../../../core/services/booking.service';
import { BookingAvailabilityService } from '../../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import { NotificationService } from '../../../../core/data/notification.service';
import type { BookingRecord, BookingStatus } from '../../../../core/models/booking.model';

@Component({
  selector: 'app-service-provider-manage-bookings',
  standalone: false,
  templateUrl: './service-provider-manage-bookings.component.html',
  styleUrls: ['./service-provider-manage-bookings.component.css'],
})
export class ServiceProviderManageBookingsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly bookingService = inject(BookingService);
  private readonly bookingAvailability = inject(BookingAvailabilityService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly notifications = inject(NotificationService);
  bookings: BookingRecord[] = [];
  filter: BookingStatus | 'all' = 'all';
  busyId = '';
  notice = '';

  async ngOnInit(): Promise<void> {
    const companyId = this.auth.user()?.companyId ?? '2';
    this.bookings = await this.bookingService.listByCompany(companyId);
  }

  get filtered(): BookingRecord[] {
    return this.bookings.filter((item) => this.filter === 'all' || item.status === this.filter);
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
}
