import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BookingService } from '../../../../../core/services/booking.service';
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
  bookings: BookingRecord[] = [];
  loading = true;
  error = '';
  cancellingId = '';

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

  async cancel(booking: BookingRecord): Promise<void> {
    this.cancellingId = booking.id;
    try {
      await this.bookingsService.updateStatus(booking.id, 'cancelled', this.auth.user()?.id ?? '', 'Cancelled by customer');
      await this.loadBookings();
    } catch { this.error = 'Could not cancel the request. Please try again.'; }
    finally { this.cancellingId = ''; }
  }
}
