import { Component, OnInit, inject } from '@angular/core';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';

@Component({
  selector: 'app-venues-listing',
  standalone: false,
  templateUrl: './venues-listing.component.html',
  styleUrls: ['./venues-listing.component.css'],
})
export class VenuesListingComponent implements OnInit {
  private readonly catalog = inject(ServiceCatalogService);
  venues: ServiceRecord[] = [];
  search = '';
  capacity = 0;
  maxPrice = 0;

  async ngOnInit(): Promise<void> {
    this.venues = await this.catalog.listPublished('venue');
  }

  get filtered(): ServiceRecord[] {
    const query = this.search.trim().toLowerCase();
    return this.venues.filter((venue) => {
      const searchable = `${venue.name} ${venue.venue?.city ?? ''} ${venue.venue?.address ?? ''} ${venue.venue?.amenities.join(' ') ?? ''}`.toLowerCase();
      return (!query || searchable.includes(query))
        && (!this.capacity || (venue.venue?.capacity.max ?? 0) >= this.capacity)
        && (!this.maxPrice || venue.pricing.amount <= this.maxPrice);
    });
  }
}
