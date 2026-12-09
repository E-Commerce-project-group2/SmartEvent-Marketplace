import { Injectable, InjectionToken, inject } from '@angular/core';
import { CompanyService } from '../data/company.service';
import { ProductService } from './product.service';
import { filterProducts } from './product-search';
import type { ProductSearchQuery, ProductSort } from './product-search';
import { companyHit, filterHits, matchesText, productHit, serviceHit, sortHits } from './search-hits';
import type { HitKind, SearchHit, SearchRequest } from './search-hits';
import { ServiceCatalogService } from './service-catalog.service';

export type { HitKind, HitSort, SearchHit, SearchRequest } from './search-hits';

/**
 * SRCH-01 provider contract. Another owner can replace what Advanced Search shows for a kind by providing one of these in their own module:
 *
 *   { provide: SEARCH_PROVIDERS, multi: true, useClass: ServiceSearchProvider }
 *
 * `search` returns the hits of that kind for the text and city; the price range, the sort and failure handling are done here.
 * A provider that fails does not hide the others: its kind is returned in `failed`. Without a provider, SearchService reads the
 * published services and the approved companies itself (read only, through their owners' services), so Advanced Search is complete today.
 */
export interface SearchProvider {
  readonly kind: HitKind;
  search(request: SearchRequest): Promise<SearchHit[]>;
}

export const SEARCH_PROVIDERS = new InjectionToken<SearchProvider[]>('SEARCH_PROVIDERS', { providedIn: 'root', factory: () => [] });

export interface SearchAllResult {
  hits: SearchHit[];
  /** Kinds whose source failed. The page says so instead of showing a silent gap. */
  failed: HitKind[];
}

const SERVICE_KINDS: HitKind[] = ['service', 'venue', 'catering'];

/** PROD-02: read live products through ProductService, then search them in the browser. */
@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly products = inject(ProductService);
  private readonly companies = inject(CompanyService);
  private readonly services = inject(ServiceCatalogService);
  private readonly providers = inject(SEARCH_PROVIDERS);

  async searchProducts(query: ProductSearchQuery = {}) {
    return filterProducts(await this.products.list(), query);
  }

  /** Products, services, venues, catering and companies, filtered by text, city and price range and sorted together. */
  async searchAll(request: SearchRequest = {}): Promise<SearchAllResult> {
    const sort = request.sort ?? 'relevance';
    const productSort: ProductSort | undefined = sort === 'relevance' ? undefined : sort;
    const provided = new Set(this.providers.map((provider) => provider.kind));
    const sources: { kinds: HitKind[]; run: () => Promise<SearchHit[]> }[] = [
      { kinds: ['product'], run: async () => (await this.searchProducts({ text: request.text, location: request.city, minPrice: request.minPrice, maxPrice: request.maxPrice, sort: productSort })).map(productHit) },
      ...this.providers.map((provider) => ({ kinds: [provider.kind], run: () => provider.search(request) })),
    ];
    // what the owners of services and companies have not provided yet: read here, read only
    if (!SERVICE_KINDS.some((kind) => provided.has(kind))) sources.push({ kinds: SERVICE_KINDS, run: () => this.serviceHits(request) });
    if (!provided.has('company')) sources.push({ kinds: ['company'], run: async () => (await this.companies.searchProvider.search({ text: request.text })).map(companyHit) });

    const settled = await Promise.allSettled(sources.map((source) => source.run()));
    const failed: HitKind[] = [];
    const hits: SearchHit[] = [];
    settled.forEach((result, i) => { if (result.status === 'fulfilled') hits.push(...result.value); else failed.push(...sources[i].kinds); });
    return { hits: sortHits(filterHits(hits, request), sort), failed };
  }

  /** Published services of approved companies that match the text. */
  private async serviceHits(request: SearchRequest): Promise<SearchHit[]> {
    const [services, approved] = await Promise.all([this.services.listPublished(), this.companies.listPublic()]);
    const ids = new Set(approved.map((company) => company.id));
    return services
      .filter((service) => ids.has(service.companyId))
      .map((service) => ({ hit: serviceHit(service), extra: `${service.description} ${service.coverage?.cities?.join(' ') ?? ''}` }))
      .filter(({ hit, extra }) => matchesText(hit, extra, request.text))
      .map(({ hit }) => hit);
  }
}
