import { Component, OnInit, inject } from '@angular/core';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord, ServiceType } from '../../../../../core/models/service.model';

@Component({
  selector: 'app-services-listing',
  standalone: false,
  templateUrl: './services-listing.component.html',
  styleUrls: ['./services-listing.component.css'],
})
export class ServicesListingComponent implements OnInit {
  private readonly catalog = inject(ServiceCatalogService);
  services: ServiceRecord[] = [];
  search = '';
  type: ServiceType | 'all' = 'all';

  async ngOnInit(): Promise<void> {
    this.services = await this.catalog.listPublished();
  }

  get filtered(): ServiceRecord[] {
    const query = this.search.trim().toLowerCase();
    return this.services.filter((item) => {
      const typeMatches = this.type === 'all' || item.serviceType === this.type;
      const text = `${item.name} ${item.description} ${item.coverage.cities.join(' ')}`.toLowerCase();
      return typeMatches && (!query || text.includes(query));
    });
  }

  typeLabel(type: ServiceType): string {
    return type === 'venue' ? 'Venue' : type === 'catering' ? 'Catering' : 'Service';
  }

  priceLabel(item: ServiceRecord): string {
    const unit = item.pricing.model === 'per_person' ? 'per person' : item.pricing.model === 'per_hour' ? 'per hour' : 'per booking';
    return `${item.pricing.amount} ${item.pricing.currency} ${unit}`;
  }
}
