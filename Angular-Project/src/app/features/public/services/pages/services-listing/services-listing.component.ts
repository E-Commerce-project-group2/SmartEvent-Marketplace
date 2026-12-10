import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CategoryService } from '../../../../../core/services/category.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { Category } from '../../../../../core/models/category.model';
import type { ServiceRecord, ServiceType } from '../../../../../core/models/service.model';
import { optionalEventQueryParams, readOptionalEventId } from '../../services-event-links';

const LISTING_CATEGORY_SLUGS = new Set([
  'venue-space-booking', 'food-catering', 'event-planning', 'decoration-design',
  'photography-media', 'sound-lighting-technical', 'transport-delivery-setup',
]);

@Component({
  selector: 'app-services-listing',
  standalone: false,
  templateUrl: './services-listing.component.html',
  styleUrls: ['./services-listing.component.css'],
})
export class ServicesListingComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly categoryCatalog = inject(CategoryService);
  services: ServiceRecord[] = [];
  categories: Category[] = [];
  search = '';
  categoryId = 'all';
  isLoading = true;
  loadError = false;
  eventId: string | null = null;

  async ngOnInit(): Promise<void> {
    this.eventId = readOptionalEventId(this.route.snapshot.queryParamMap.get('eventId'));
    try {
      this.services = await this.catalog.listPublished();
    } catch {
      this.loadError = true;
    } finally {
      this.isLoading = false;
    }
    try {
      this.categories = (await this.categoryCatalog.listProviderCategories()).filter((category) => LISTING_CATEGORY_SLUGS.has(category.slug));
    } catch {
      this.categories = [];
    }
  }

  get eventQueryParams(): { eventId: string } | null {
    return optionalEventQueryParams(this.eventId);
  }

  get filtered(): ServiceRecord[] {
    const query = this.search.trim().toLowerCase();
    return this.services.filter((item) => {
      const categoryMatches = this.categoryId === 'all' || item.categoryId === this.categoryId;
      const text = `${item.name} ${item.description} ${item.coverage.cities.join(' ')}`.toLowerCase();
      return categoryMatches && (!query || text.includes(query));
    });
  }

  typeLabel(type: ServiceType): string {
    return type === 'venue' ? 'Venue' : type === 'catering' ? 'Catering' : 'Service';
  }

  imageFallback(type: ServiceType): string {
    return type === 'venue' ? '/ensemble-public/venue.webp' : type === 'catering' ? '/ensemble-public/catering.webp' : '/ensemble-public/production.webp';
  }

  useFallback(event: Event, type: ServiceType): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = this.imageFallback(type);
  }

  priceLabel(item: ServiceRecord): string {
    const unit = item.pricing.model === 'per_person' ? 'per person' : item.pricing.model === 'per_hour' ? 'per hour' : 'per booking';
    return `${item.pricing.amount} ${item.pricing.currency} ${unit}`;
  }
}
