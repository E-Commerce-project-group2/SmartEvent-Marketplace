import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';

@Component({
  selector: 'app-venue-details',
  standalone: false,
  templateUrl: './venue-details.component.html',
  styleUrls: ['./venue-details.component.css'],
})
export class VenueDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  venue: ServiceRecord | null = null;

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const record = await this.catalog.getById(id);
      this.venue = record?.serviceType === 'venue' ? record : null;
    }
  }

  providerList(key: string): string[] {
    const nestedValue = (this.venue?.venue as (NonNullable<ServiceRecord['venue']> & Record<string, unknown>) | null | undefined)?.[key];
    const value = nestedValue ?? this.venue?.providerDetails?.[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = '/ensemble-public/venue.webp';
  }
}
