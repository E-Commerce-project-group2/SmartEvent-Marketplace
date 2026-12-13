import type { CompanySearchHit } from '../data/company-directory';
import type { Product } from '../models/product.model';
import type { ServiceRecord } from '../models/service.model';
import { catalogPhoto } from '../../members/abdallah/products/catalog-photo';

/**
 * SRCH-01: what Advanced Search shows for products, services, venues, catering and companies, in one shape, so one sort works across
 * them. Products are mapped here. Services, venues and catering (SRCH-02, Dana) and companies (SRCH-03, Tariq) plug in by providing
 * a `SearchProvider` (see search.service.ts); none of their data is read here.
 */
export type HitKind = 'product' | 'service' | 'venue' | 'catering' | 'company';
export type HitSort = 'relevance' | 'price-low' | 'price-high' | 'rating' | 'popular' | 'name';

export interface SearchHit {
  kind: HitKind;
  id: string;
  title: string;
  subtitle: string;
  city: string;
  /** The price people compare: the lowest sale or daily price. Null when there is none (a company). */
  price: number | null;
  rating: number;
  /** How often it is chosen: the number of ratings today (`PROD-09` can feed real orders later). */
  popularity: number;
  /** Router link to the detail page. */
  link: string[];
  image: string;
}

export interface SearchRequest {
  text?: string;
  city?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  sort?: HitSort;
}

export function productHit(p: Product): SearchHit {
  const prices = [p.sale?.price, p.rental?.dailyPrice].filter((n): n is number => typeof n === 'number');
  return {
    kind: 'product', id: p.id, title: p.name, subtitle: p.offerType === 'both' ? 'Sale and rental' : p.offerType === 'sale' ? 'For sale' : 'For rent',
    city: p.location?.city ?? '', price: prices.length ? Math.min(...prices) : null, rating: p.rating?.avg ?? 0, popularity: p.rating?.count ?? 0,
    link: ['/products', p.id], image: catalogPhoto(p),
  };
}

/** A company from Tariq's read-only search provider (CompanyService.searchProvider). It has no price; its rating and review count are its own. */
export function companyHit(c: CompanySearchHit): SearchHit {
  return {
    kind: 'company', id: c.id, title: c.name, subtitle: c.tagline || (c.companyType === 'service_provider' ? 'Service provider' : 'Equipment company'),
    city: c.city, price: null, rating: c.rating, popularity: c.reviewCount, link: c.link.split('/').filter(Boolean), image: c.logo,
  };
}

const SERVICE_ROUTE: Record<ServiceRecord['serviceType'], string> = { service: 'services', venue: 'venues', catering: 'catering' };

/** A published service, venue or catering listing. The price people compare is the starting price: the amount, or the price per person for catering. */
export function serviceHit(s: ServiceRecord): SearchHit {
  const price = s.serviceType === 'catering' && s.catering ? s.catering.pricePerPerson : s.pricing?.amount;
  return {
    kind: s.serviceType, id: s.id, title: s.name, subtitle: s.serviceType === 'venue' ? 'Venue' : s.serviceType === 'catering' ? 'Catering' : 'Service',
    city: s.venue?.city ?? s.coverage?.cities?.[0] ?? '', price: typeof price === 'number' && price > 0 ? price : null,
    rating: s.rating?.avg ?? 0, popularity: s.rating?.count ?? 0, link: ['/' + SERVICE_ROUTE[s.serviceType], s.id], image: s.images?.[0]?.url ?? '',
  };
}

/** Plain text match on the fields a shopper types into the search box. An empty text matches everything. */
export function matchesText(hit: Pick<SearchHit, 'title' | 'subtitle'>, extra: string, text: string | undefined): boolean {
  const needle = (text ?? '').trim().toLocaleLowerCase();
  return !needle || `${hit.title} ${hit.subtitle} ${extra}`.toLocaleLowerCase().includes(needle);
}

const priceOf = (hit: SearchHit, missing: number): number => hit.price ?? missing;

/** One order for every kind of result. Results without a price go last when sorting by price. Ties fall back to the name. */
export function sortHits(hits: readonly SearchHit[], sort: HitSort = 'relevance'): SearchHit[] {
  const byName = (a: SearchHit, b: SearchHit): number => a.title.localeCompare(b.title);
  const copy = [...hits];
  if (sort === 'relevance') return copy;
  if (sort === 'name') return copy.sort(byName);
  if (sort === 'price-low') return copy.sort((a, b) => priceOf(a, Infinity) - priceOf(b, Infinity) || byName(a, b));
  if (sort === 'price-high') return copy.sort((a, b) => (b.price ?? -1) - (a.price ?? -1) || byName(a, b));
  if (sort === 'rating') return copy.sort((a, b) => b.rating - a.rating || b.popularity - a.popularity || byName(a, b));
  return copy.sort((a, b) => b.popularity - a.popularity || b.rating - a.rating || byName(a, b));
}

/** Applies the price range to hits that have a price (a company has none and is kept) and the city text. */
export function filterHits(hits: readonly SearchHit[], request: SearchRequest): SearchHit[] {
  const city = request.city?.trim().toLocaleLowerCase() ?? '';
  return hits.filter((hit) => {
    if (city && !hit.city.toLocaleLowerCase().includes(city)) return false;
    if (hit.price !== null && request.minPrice != null && hit.price < request.minPrice) return false;
    if (hit.price !== null && request.maxPrice != null && hit.price > request.maxPrice) return false;
    return true;
  });
}
