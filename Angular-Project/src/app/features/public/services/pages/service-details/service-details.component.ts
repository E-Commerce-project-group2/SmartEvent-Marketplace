import { Component, HostListener, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { optionalEventQueryParams, readOptionalEventId } from '../../services-event-links';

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
  service: ServiceRecord | null = null;
  provider: CompanyRecord | null = null;
  eventId: string | null = null;
  selectedPhotoIndex = 0;
  activePortfolioItem: NonNullable<ServiceRecord['portfolio']>[number] | null = null;
  activePortfolioIndex = 0;

  get currentPhoto(): { url: string; alt?: string } | null {
    return this.service?.images[this.selectedPhotoIndex] ?? this.service?.images[0] ?? null;
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    this.eventId = readOptionalEventId(this.route.snapshot.queryParamMap.get('eventId'));
    if (id) {
      this.service = await this.catalog.getById(id);
      if (this.service) {
        const provider = await this.companies.getById(this.service.companyId);
        this.provider = provider?.status === 'approved' ? provider : null;
      }
    }
  }

  get eventQueryParams(): { eventId: string } | null {
    return optionalEventQueryParams(this.eventId);
  }

  selectPhoto(index: number): void {
    if (index >= 0 && index < (this.service?.images.length ?? 0)) this.selectedPhotoIndex = index;
  }

  openPortfolioImage(item: NonNullable<ServiceRecord['portfolio']>[number]): void {
    this.activePortfolioIndex = this.service?.portfolio?.findIndex((photo) => photo.id === item.id) ?? 0;
    this.activePortfolioItem = item;
  }

  closePortfolioImage(): void {
    this.activePortfolioItem = null;
  }

  movePortfolioImage(direction: number): void {
    const portfolio = this.service?.portfolio ?? [];
    if (portfolio.length < 2) return;
    this.activePortfolioIndex = (this.activePortfolioIndex + direction + portfolio.length) % portfolio.length;
    this.activePortfolioItem = portfolio[this.activePortfolioIndex];
  }

  @HostListener('document:keydown.escape')
  closePortfolioImageOnEscape(): void {
    this.closePortfolioImage();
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
    return this.service?.serviceType === 'venue' ? '/ensemble-public/venue.webp' : this.service?.serviceType === 'catering' ? '/ensemble-public/catering.webp' : '/ensemble-public/production.webp';
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = this.imageFallback();
  }
}
