import { Component, OnInit, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { categoryServiceImage, serviceGalleryImages } from '../../../services/service-images';
import { formatTimeForDisplay } from '../../../../../members/dana/utils/time-display';

@Component({
  selector: 'app-venue-details',
  standalone: false,
  templateUrl: './venue-details.component.html',
  styleUrls: ['./venue-details.component.css'],
})
export class VenueDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly language = inject(LanguageService);
  private readonly sanitizer = inject(DomSanitizer);
  venue: ServiceRecord | null = null;
  mapFrameUrl: SafeResourceUrl | null = null;
  mapOpenUrl = '';
  mapIsApproximate = false;
  selectedPhotoIndex = 0;

  get galleryImages(): { url: string; alt: string }[] {
    return serviceGalleryImages(this.venue, 'venue-space-booking');
  }

  get currentPhoto(): { url: string; alt: string } | null {
    return this.galleryImages[this.selectedPhotoIndex] ?? this.galleryImages[0] ?? null;
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const record = await this.catalog.getById(id);
      this.venue = record?.serviceType === 'venue' ? record : null;
      this.prepareMap();
    }
  }

  private prepareMap(): void {
    const details = this.venue?.venue;
    if (!details) return;
    const savedPoint = this.validPoint(details.lat, details.lng);
    const point = savedPoint ?? this.demoCityPoint(details.city || this.venue?.coverage.cities[0] || '');
    if (!point) return;
    this.mapIsApproximate = !savedPoint || details.locationIsApproximate === true;
    const delta = 0.006;
    const bounds = [point.lng - delta, point.lat - delta, point.lng + delta, point.lat + delta].map((value) => value.toFixed(5)).join(',');
    const lat = point.lat.toFixed(6);
    const lng = point.lng.toFixed(6);
    const embed = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${lat},${lng}`;
    this.mapFrameUrl = this.sanitizer.bypassSecurityTrustResourceUrl(embed);
    this.mapOpenUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
  }

  private validPoint(latitude: unknown, longitude: unknown): { lat: number; lng: number } | null {
    if (typeof latitude !== 'number' || typeof longitude !== 'number'
      || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
    return { lat: latitude, lng: longitude };
  }

  private demoCityPoint(city: string): { lat: number; lng: number } | null {
    const points: Record<string, { lat: number; lng: number }> = {
      amman: { lat: 31.9539, lng: 35.9106 }, 'عمان': { lat: 31.9539, lng: 35.9106 },
      zarqa: { lat: 32.0728, lng: 36.088 }, 'الزرقاء': { lat: 32.0728, lng: 36.088 },
      irbid: { lat: 32.5556, lng: 35.85 }, 'إربد': { lat: 32.5556, lng: 35.85 }, 'اربد': { lat: 32.5556, lng: 35.85 },
      aqaba: { lat: 29.5321, lng: 35.0063 }, 'العقبة': { lat: 29.5321, lng: 35.0063 },
      madaba: { lat: 31.7167, lng: 35.7939 }, 'مادبا': { lat: 31.7167, lng: 35.7939 },
      salt: { lat: 32.0392, lng: 35.7272 }, 'السلط': { lat: 32.0392, lng: 35.7272 },
    };
    const value = city.trim().toLowerCase();
    const key = Object.keys(points).find((name) => value === name || value.includes(name));
    return key ? points[key] : null;
  }

  providerList(key: string): string[] {
    const nestedValue = (this.venue?.venue as (NonNullable<ServiceRecord['venue']> & Record<string, unknown>) | null | undefined)?.[key];
    const value = nestedValue ?? this.venue?.providerDetails?.[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  selectPhoto(index: number): void {
    if (index >= 0 && index < this.galleryImages.length) this.selectedPhotoIndex = index;
  }

  priceLabel(): string {
    const price = this.venue?.pricing;
    if (!price) return '';
    const unit = price.model === 'per_hour' ? 'per hour'
      : price.model === 'per_person' ? 'per person' : 'per booking';
    return `${price.amount} ${price.currency} ${unit}`;
  }

  formatOpeningTime(time: string): string {
    return formatTimeForDisplay(time);
  }

  ratingCountLabel(count: number): string {
    if (this.language.lang() === 'ar') return `${count} ${count === 1 ? 'تقييم' : 'تقييمات'}`;
    return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = this.venue ? categoryServiceImage(this.venue, 'venue-space-booking') : '/ensemble-public/venue.webp';
  }
}
