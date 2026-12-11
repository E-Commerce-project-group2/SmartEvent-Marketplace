import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CategoryService } from '../../../../../core/services/category.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { Category } from '../../../../../core/models/category.model';
import type { ServiceRecord, ServiceType } from '../../../../../core/models/service.model';
import { optionalEventQueryParams, readOptionalEventId } from '../../services-event-links';
import { categoryServiceImage, serviceCardImage } from '../../service-images';

const LISTING_CATEGORY_SLUGS = new Set([
  'venue-space-booking', 'food-catering', 'event-planning', 'decoration-design',
  'photography-media', 'sound-lighting-technical', 'transport-delivery-setup', 'delivery',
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
  @ViewChild('results') private resultsAnchor?: ElementRef<HTMLElement>;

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

  selectCategory(categoryId: string): void {
    this.categoryId = categoryId;
    setTimeout(() => this.resultsAnchor?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  get filtered(): ServiceRecord[] {
    const query = this.search.trim().toLowerCase();
    return this.services.filter((item) => {
      const categoryMatches = this.categoryId === 'all' || item.categoryId === this.categoryId;
      const text = `${item.name} ${item.description} ${item.coverage.cities.join(' ')}`.toLowerCase();
      return categoryMatches && (!query || text.includes(query));
    });
  }

  categoryLabel(item: ServiceRecord): { name: string; nameAr: string } | undefined {
    const category = this.categories.find((candidate) => candidate.id === item.categoryId);
    if (!category) return undefined;

    const shortLabels: Record<string, { name: string; nameAr: string }> = {
      'venue-space-booking': { name: 'Venue', nameAr: 'قاعة' },
      'food-catering': { name: 'Catering', nameAr: 'تموين' },
      'event-planning': { name: 'Event Planning', nameAr: 'تخطيط الفعاليات' },
      'decoration-design': { name: 'Decoration', nameAr: 'ديكور' },
      'photography-media': { name: 'Photography', nameAr: 'تصوير' },
      'sound-lighting-technical': { name: 'Sound & Lighting', nameAr: 'صوت وإضاءة' },
      'transport-delivery-setup': { name: 'Delivery & Setup', nameAr: 'توصيل وتركيب' },
      delivery: { name: 'Delivery', nameAr: 'توصيل' },
    };

    return shortLabels[category.slug] ?? category;
  }

  typeLabel(type: ServiceType): string {
    return type === 'venue' ? 'Venue' : type === 'catering' ? 'Catering' : 'Service';
  }

  imageFor(item: ServiceRecord): { url: string; alt: string } {
    const slug = this.categories.find((category) => category.id === item.categoryId)?.slug ?? '';
    return serviceCardImage(item, slug);
  }

  imageFallback(item: ServiceRecord): string {
    const slug = this.categories.find((category) => category.id === item.categoryId)?.slug ?? '';
    return categoryServiceImage(item, slug);
  }

  useFallback(event: Event, item: ServiceRecord): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = this.imageFallback(item);
  }

  priceLabel(item: ServiceRecord): string {
    const unit = item.pricing.model === 'per_person' ? 'per person' : item.pricing.model === 'per_hour' ? 'per hour' : 'per booking';
    return `${item.pricing.amount} ${item.pricing.currency} ${unit}`;
  }
}
