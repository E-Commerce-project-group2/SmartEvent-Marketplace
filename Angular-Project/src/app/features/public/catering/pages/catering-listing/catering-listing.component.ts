import { Component, OnInit, inject } from '@angular/core';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';

@Component({
  selector: 'app-catering-listing',
  standalone: false,
  templateUrl: './catering-listing.component.html',
  styleUrls: ['./catering-listing.component.css'],
})
export class CateringListingComponent implements OnInit {
  private readonly catalog = inject(ServiceCatalogService);
  caterers: ServiceRecord[] = [];
  search = '';
  guests = 0;
  isLoading = true;
  loadError = false;

  async ngOnInit(): Promise<void> {
    try {
      this.caterers = await this.catalog.listPublished('catering');
    } catch {
      this.loadError = true;
    } finally {
      this.isLoading = false;
    }
  }

  get filtered(): ServiceRecord[] {
    const query = this.search.trim().toLowerCase();
    return this.caterers.filter((item) => {
      const searchable = `${item.name} ${item.description} ${item.coverage.cities.join(' ')} ${item.catering?.menu.map((menuItem) => menuItem.name).join(' ')}`.toLowerCase();
      return (!query || searchable.includes(query)) && (!this.guests || (item.catering?.maxGuests ?? 0) >= this.guests);
    });
  }

  menuPreview(item: ServiceRecord): string {
    return item.catering?.menu.slice(0, 3).map((menuItem) => menuItem.name).join(' · ') ?? '';
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = '/ensemble-public/catering.webp';
  }
}
