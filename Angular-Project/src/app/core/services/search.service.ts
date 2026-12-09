import { Injectable, InjectionToken, inject } from '@angular/core';
import { ProductService } from './product.service';
import { filterProducts } from './product-search';
import type { ProductSearchQuery, ProductSort } from './product-search';
import { filterHits, productHit, sortHits } from './search-hits';
import type { HitKind, SearchHit, SearchRequest } from './search-hits';

export type { HitKind, HitSort, SearchHit, SearchRequest } from './search-hits';

/**
 * SRCH-01 provider contract. Services, venues and catering (SRCH-02, Dana) and companies (SRCH-03, Tariq) add themselves to
 * Advanced Search by providing one of these in their own module, for example:
 *
 *   { provide: SEARCH_PROVIDERS, multi: true, useClass: ServiceSearchProvider }
 *
 * `search` returns the hits of that kind for the text and city; the price range, the sort and failure handling are done here.
 * A provider that fails does not hide the others: its kind is returned in `failed`.
 */
export interface SearchProvider {
  readonly kind: HitKind;
  search(request: SearchRequest): Promise<SearchHit[]>;
}

export const SEARCH_PROVIDERS = new InjectionToken<SearchProvider[]>('SEARCH_PROVIDERS', { providedIn: 'root', factory: () => [] });

export interface SearchAllResult {
  hits: SearchHit[];
  /** Kinds whose provider failed. The page says so instead of showing a silent gap. */
  failed: HitKind[];
}

/** PROD-02: read live products through ProductService, then search them in the browser. */
@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly products = inject(ProductService);
  private readonly providers = inject(SEARCH_PROVIDERS);

  async searchProducts(query: ProductSearchQuery = {}) {
    return filterProducts(await this.products.list(), query);
  }

  /** Products and every registered provider, filtered by price range and city and sorted together. */
  async searchAll(request: SearchRequest = {}): Promise<SearchAllResult> {
    const sort = request.sort ?? 'relevance';
    const productSort: ProductSort | undefined = sort === 'relevance' ? undefined : sort === 'price-low' || sort === 'price-high' || sort === 'name' || sort === 'rating' || sort === 'popular' ? sort : undefined;
    const sources: { kind: HitKind; run: () => Promise<SearchHit[]> }[] = [
      { kind: 'product', run: async () => (await this.searchProducts({ text: request.text, location: request.city, minPrice: request.minPrice, maxPrice: request.maxPrice, sort: productSort })).map(productHit) },
      ...this.providers.map((provider) => ({ kind: provider.kind, run: () => provider.search(request) })),
    ];
    const settled = await Promise.allSettled(sources.map((source) => source.run()));
    const failed: HitKind[] = [];
    const hits: SearchHit[] = [];
    settled.forEach((result, i) => { if (result.status === 'fulfilled') hits.push(...result.value); else failed.push(sources[i].kind); });
    return { hits: sortHits(filterHits(hits, request), sort), failed };
  }
}
