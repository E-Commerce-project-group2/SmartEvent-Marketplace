import { Injectable, inject } from '@angular/core';
import { BookingService } from './booking.service';
import { checkBookingAvailability } from './booking-availability-rules';
import type { BookingCandidate, BookingAvailabilityResult } from './booking-availability-rules';
import type { ServiceRecord } from '../models/service.model';

@Injectable({ providedIn: 'root' })
export class BookingAvailabilityService {
  private readonly bookings = inject(BookingService);

  async check(service: ServiceRecord, candidate: BookingCandidate, ignoreBookingId = ''): Promise<BookingAvailabilityResult> {
    const records = await this.bookings.list();
    return checkBookingAvailability(service, candidate, records, this.today(), ignoreBookingId);
  }

  private today(): string {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
