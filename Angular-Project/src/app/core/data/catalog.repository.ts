import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { CacheService } from './cache.service';
import type { Company, Page, Product, Query, Service, Venue } from './models';

/** Read-only catalog from the External API. Used by pages, dashboards AND AI tools. */
@Injectable({ providedIn: 'root' })
export class CatalogRepository {
  protected readonly api = inject(ApiService);
  protected readonly cache = inject(CacheService);

  products(_q: Query): Promise<Page<Product>> { throw new Error('CatalogRepository.products: not implemented'); }
  services(_q: Query): Promise<Page<Service>> { throw new Error('CatalogRepository.services: not implemented'); }
  venues(_q: Query): Promise<Page<Venue>> { throw new Error('CatalogRepository.venues: not implemented'); }
  companies(_q: Query): Promise<Page<Company>> { throw new Error('CatalogRepository.companies: not implemented'); }
}
