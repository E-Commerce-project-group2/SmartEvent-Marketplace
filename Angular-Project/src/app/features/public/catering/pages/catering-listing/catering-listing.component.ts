import { Component, OnInit, inject } from '@angular/core';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import { categoryServiceImage, serviceCardImage } from '../../../services/service-images';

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
  guests: number | null = null;
  cateringType = '';
  readonly cateringTypes = [
    { value: 'buffet', label: 'Buffet' },
    { value: 'meal', label: 'Meals' },
    { value: 'dessert', label: 'Desserts' },
    { value: 'beverage', label: 'Beverages' },
    { value: 'coffee', label: 'Coffee & hospitality' },
    { value: 'conference', label: 'Conference catering' },
  ];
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
      const searchable = `${item.name} ${item.description} ${item.coverage.cities.join(' ')} ${item.catering?.menu.map((menuItem) => `${menuItem.name} ${menuItem.section}`).join(' ')}`.toLowerCase();
      return (!query || searchable.includes(query))
        && (!this.guests || (item.catering?.maxGuests ?? 0) >= this.guests)
        && (!this.cateringType || this.matchesCateringType(item, this.cateringType));
    });
  }

  private matchesCateringType(item: ServiceRecord, type: string): boolean {
    const menu = item.catering?.menu ?? [];
    const packages = item.packages.flatMap((servicePackage) => servicePackage.includes);
    const text = [item.name, item.description, ...menu.flatMap((entry) => [entry.name, entry.section]), ...packages]
      .join(' ').toLowerCase();
    const patterns: Record<string, RegExp> = {
      buffet: /\bbuffet\b/,
      meal: /\b(?:meals?|main|lunch|dinner)\b/,
      dessert: /\bdesserts?\b/,
      beverage: /\b(?:beverages?|drinks?|juice|water)\b/,
      coffee: /\b(?:coffee|tea|hospitality)\b/,
      conference: /\b(?:conference|corporate catering)\b/,
    };
    return patterns[type]?.test(text) ?? false;
  }

  menuPreview(item: ServiceRecord): string {
    return item.catering?.menu.slice(0, 3).map((menuItem) => menuItem.name).join(' · ') ?? '';
  }

  imageFor(item: ServiceRecord): { url: string; alt: string } { return serviceCardImage(item, 'food-catering'); }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = categoryServiceImage({ serviceType: 'catering', categoryId: '2' }, 'food-catering');
  }
}
