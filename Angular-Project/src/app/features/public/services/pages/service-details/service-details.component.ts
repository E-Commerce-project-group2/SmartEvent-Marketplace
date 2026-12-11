import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { CategoryService } from '../../../../../core/services/category.service';
import type { Category } from '../../../../../core/models/category.model';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { optionalEventQueryParams, readOptionalEventId } from '../../services-event-links';
import { categoryServiceImage, serviceGalleryImages } from '../../service-images';
import { formatTimeForDisplay } from '../../../../../members/dana/utils/time-display';

@Component({
  selector: 'app-service-details',
  standalone: false,
  templateUrl: './service-details.component.html',
  styleUrls: ['./service-details.component.css'],
})
export class ServiceDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly categoryCatalog = inject(CategoryService);
  private readonly language = inject(LanguageService);
  service: ServiceRecord | null = null;
  provider: CompanyRecord | null = null;
  category: Category | null = null;
  eventId: string | null = null;
  selectedPhotoIndex = 0;

  get currentPhoto(): { url: string; alt?: string } | null {
    return this.galleryImages[this.selectedPhotoIndex] ?? this.galleryImages[0] ?? null;
  }

  get galleryImages(): { url: string; alt: string }[] {
    return serviceGalleryImages(this.service, this.category?.slug ?? '');
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    this.eventId = readOptionalEventId(this.route.snapshot.queryParamMap.get('eventId'));
    if (id) {
      this.service = await this.catalog.getById(id);
      if (this.service) {
        const [provider, categories] = await Promise.allSettled([
          this.companies.getById(this.service.companyId),
          this.categoryCatalog.listProviderCategories(),
        ]);
        if (provider.status === 'fulfilled') this.provider = provider.value?.status === 'approved' ? provider.value : null;
        if (categories.status === 'fulfilled') this.category = categories.value.find((item) => item.id === this.service?.categoryId) ?? null;
      }
    }
  }

  get eventQueryParams(): { eventId: string } | null {
    return optionalEventQueryParams(this.eventId);
  }

  formatOpeningTime(time: string): string {
    return formatTimeForDisplay(time);
  }

  typeLabel(): { name: string; nameAr: string } {
    if (this.category) return this.category;
    return this.service?.serviceType === 'venue' ? { name: 'Venue', nameAr: 'قاعة' }
      : this.service?.serviceType === 'catering' ? { name: 'Catering', nameAr: 'تموين' }
        : { name: 'Event service', nameAr: 'خدمة فعاليات' };
  }

  ratingCountLabel(count: number): string {
    if (this.language.lang() === 'ar') return `${count} ${count === 1 ? 'تقييم' : 'تقييمات'}`;
    return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
  }

  selectPhoto(index: number): void {
    if (index >= 0 && index < this.galleryImages.length) this.selectedPhotoIndex = index;
  }

  providerFactLabel(key: string): string {
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, (value) => value.toUpperCase());
  }

  providerFactValue(value: string | number | boolean | string[]): string {
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
  }

  imageFallback(): string {
    return this.service ? categoryServiceImage(this.service, this.category?.slug ?? '') : '/ensemble-public/production.webp';
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = this.imageFallback();
  }
}
