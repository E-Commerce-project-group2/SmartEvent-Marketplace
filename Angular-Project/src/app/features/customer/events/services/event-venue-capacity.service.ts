import { Injectable, inject } from '@angular/core';
import { BookingService } from '../../../../core/services/booking.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import type { EventModel } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class EventVenueCapacityService {
  private readonly bookings = inject(BookingService);
  private readonly catalog = inject(ServiceCatalogService);

  async getCapacity(event: EventModel): Promise<number | null> {
    const venues = (await this.bookings.getByEvent(event.id))
      .filter(booking => booking.serviceType === 'venue' && booking.status === 'confirmed');
    const venue = venues.find(booking => booking.id === event.venue.bookingId)
      ?? (venues.length === 1 ? venues[0] : undefined);
    if (!venue) return null;

    const service = await this.catalog.getById(venue.serviceId);
    const maximum = service?.venue?.capacity.max;
    return typeof maximum === 'number' && Number.isInteger(maximum) && maximum > 0 ? maximum : null;
  }
}
