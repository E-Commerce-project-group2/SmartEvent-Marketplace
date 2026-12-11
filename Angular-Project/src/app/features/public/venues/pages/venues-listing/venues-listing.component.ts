import { Component, OnInit, inject } from '@angular/core';
import { BookingService } from '../../../../../core/services/booking.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import type { BookingRecord } from '../../../../../core/models/booking.model';
import { hasBlockingBooking } from './venue-date-availability';
import { serviceCardImage } from '../../../services/service-images';

@Component({
  selector: 'app-venues-listing',
  standalone: false,
  templateUrl: './venues-listing.component.html',
  styleUrls: ['./venues-listing.component.css'],
})
export class VenuesListingComponent implements OnInit {
  private readonly catalog = inject(ServiceCatalogService);
  private readonly bookingCatalog = inject(BookingService);
  venues: ServiceRecord[] = [];
  bookings: BookingRecord[] = [];
  search = '';
  capacity: number | null = null;
  maxPrice: number | null = null;
  eventType = '';
  amenity = '';
  availableDate = '';
  isLoading = true;
  loadError = false;
  bookingLoadError = false;

  async ngOnInit(): Promise<void> {
    const [venueResult, bookingResult] = await Promise.allSettled([
      this.catalog.listPublished('venue'),
      this.bookingCatalog.list(),
    ]);
    if (venueResult.status === 'fulfilled') this.venues = venueResult.value;
    else this.loadError = true;
    if (bookingResult.status === 'fulfilled') this.bookings = bookingResult.value;
    else this.bookingLoadError = true;
    this.isLoading = false;
  }

  get venueEventTypes(): string[] {
    return [...new Set(this.venues.flatMap((venue) => this.providerList(venue, 'eventTypes')))];
  }

  get venueAmenities(): string[] {
    return [...new Set(this.venues.flatMap((venue) => this.providerList(venue, 'amenities')))].sort((a, b) => a.localeCompare(b));
  }

  get filtered(): ServiceRecord[] {
    if (this.availableDate && this.bookingLoadError) return [];
    const query = this.search.trim().toLowerCase();
    return this.venues.filter((venue) => {
      const searchable = `${venue.name} ${venue.venue?.city ?? ''} ${venue.venue?.address ?? ''} ${venue.venue?.amenities.join(' ') ?? ''}`.toLowerCase();
      return (!query || searchable.includes(query))
        && (!this.capacity || (venue.venue?.capacity.max ?? 0) >= this.capacity)
        && (!this.maxPrice || venue.pricing.amount <= this.maxPrice)
        && (!this.eventType || this.providerList(venue, 'eventTypes').includes(this.eventType))
        && (!this.amenity || this.providerList(venue, 'amenities').includes(this.amenity))
        && (!this.availableDate || (!venue.availability.blockedDates.includes(this.availableDate)
          && this.availableDate >= this.minimumDate(venue.availability.leadTimeDays)
          && !hasBlockingBooking(venue.id, this.availableDate, this.bookings)));
    });
  }

  providerList(venue: ServiceRecord, key: string): string[] {
    const nestedValue = (venue.venue as (NonNullable<ServiceRecord['venue']> & Record<string, unknown>) | null | undefined)?.[key];
    const value = nestedValue ?? venue.providerDetails?.[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  minimumDate(leadTimeDays: number): string {
    const date = new Date();
    date.setDate(date.getDate() + leadTimeDays);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = '/ensemble-public/venue.webp';
  }

  imageFor(venue: ServiceRecord): { url: string; alt: string } { return serviceCardImage(venue, 'venue-space-booking'); }

  priceLabel(venue: ServiceRecord): string {
    const unit = venue.pricing.model === 'per_hour' ? 'per hour'
      : venue.pricing.model === 'per_person' ? 'per person' : 'per booking';
    return `${venue.pricing.amount} ${venue.pricing.currency} ${unit}`;
  }
}
