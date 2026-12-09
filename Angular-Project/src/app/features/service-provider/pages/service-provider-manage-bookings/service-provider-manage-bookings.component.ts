import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { BookingService } from '../../../../core/services/booking.service';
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
    const updated = await this.bookingService.updateStatus(booking.id, status, userId);
    if (updated) {
      this.bookings = this.bookings.map((item) => item.id === updated.id ? updated : item);
      this.notice = status === 'confirmed' ? 'Booking request confirmed.' : 'Booking request rejected.';
    }
    this.busyId = '';
  }
}
