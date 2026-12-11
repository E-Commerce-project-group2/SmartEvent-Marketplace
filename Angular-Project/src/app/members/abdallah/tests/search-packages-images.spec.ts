import '@angular/compiler';
import { Injector } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterHits, productHit, sortHits } from '../../../core/services/search-hits';
import type { SearchHit } from '../../../core/services/search-hits';
import { SEARCH_PROVIDERS, SearchService } from '../../../core/services/search.service';
import type { SearchProvider } from '../../../core/services/search.service';
import { ProductService } from '../../../core/services/product.service';
import { CompanyService } from '../../../core/data/company.service';
import { ServiceCatalogService } from '../../../core/services/service-catalog.service';
import { imageLinksError, isImageUrl, tidyImageLinks } from '../../../core/services/image-links';
import { priceRangeError } from '../../../core/services/product-search';

import { buildPackageRecord, emptyPackageDraft, packageOfferType, packageToDraft, validatePackage } from '../products/package-record';
import { PackageEditor } from '../products/package-editor';
import type { Product } from '../../../core/models/product.model';
import { chair } from './fixtures';

test('listing: price bounds reject negatives and reversed ranges', () => {
  assert.equal(priceRangeError(null, null), '');
  assert.equal(priceRangeError(10, 20), '');
  assert.match(priceRangeError(-1, null), /0 or more/);
  assert.match(priceRangeError(20, 10), /Minimum price/);
});

const hit = (over: Partial<SearchHit>): SearchHit => ({ kind: 'service', id: '1', title: 'A', subtitle: '', city: 'Amman', price: 10, rating: 4, popularity: 3, link: ['/x'], image: '', ...over });

test('SRCH-01: one sort for every kind of result, no price goes last', () => {
  const hits = [hit({ id: 'a', title: 'B', price: 30 }), hit({ id: 'b', title: 'A', price: null, kind: 'company' }), hit({ id: 'c', title: 'C', price: 10, rating: 5, popularity: 9 })];
  assert.deepEqual(sortHits(hits, 'price-low').map((h) => h.id), ['c', 'a', 'b']);
  assert.deepEqual(sortHits(hits, 'price-high').map((h) => h.id), ['a', 'c', 'b']);
  assert.deepEqual(sortHits(hits, 'rating')[0].id, 'c');
  assert.deepEqual(sortHits(hits, 'popular')[0].id, 'c');
  assert.deepEqual(sortHits(hits, 'name').map((h) => h.id), ['b', 'a', 'c']);
  assert.deepEqual(sortHits(hits, 'relevance').map((h) => h.id), ['a', 'b', 'c']);
});

test('SRCH-01: price range and city apply to hits that have a price; a company is kept', () => {
  const hits = [hit({ id: 'a', price: 5 }), hit({ id: 'b', price: 50 }), hit({ id: 'c', price: null, kind: 'company' }), hit({ id: 'd', price: 20, city: 'Irbid' })];
  assert.deepEqual(filterHits(hits, { minPrice: 10, maxPrice: 40 }).map((h) => h.id), ['c', 'd']);
  assert.deepEqual(filterHits(hits, { city: 'irbid' }).map((h) => h.id), ['d']);
});

const noCompanies = { searchProvider: { search: async () => [] }, listPublic: async () => [{ id: '1' }] };
const noServices = { listPublished: async () => [] };
function searchService(parts: { products?: unknown; providers?: SearchProvider[]; companies?: unknown; services?: unknown }): SearchService {
  const injector = Injector.create({ providers: [
    { provide: ProductService, useValue: parts.products ?? { list: async () => [] } }, { provide: CompanyService, useValue: parts.companies ?? noCompanies },
    { provide: ServiceCatalogService, useValue: parts.services ?? noServices }, { provide: SEARCH_PROVIDERS, useValue: parts.providers ?? [] },
    { provide: SearchService, useClass: SearchService, deps: [] },
  ] });
  return injector.get(SearchService);
}

test('SRCH-01: searchAll merges products with providers, and a failing provider does not hide the rest', async () => {
  const good: SearchProvider = { kind: 'service', search: async () => [hit({ id: 's1', title: 'DJ', price: 1 })] };
  const bad: SearchProvider = { kind: 'company', search: async () => { throw new Error('down'); } };
  const result = await searchService({ products: { list: async () => [chair({ name: 'Banquet Chair' })] }, providers: [good, bad] }).searchAll({ sort: 'price-low' });
  assert.deepEqual(result.hits.map((h) => h.id), ['s1', '1']);
  assert.deepEqual(result.failed, ['company']);
  assert.equal(productHit(chair()).price, 2.5);
});

test('SRCH-01: with no providers, Advanced Search reads published services of approved companies and the approved companies itself', async () => {
  const service = (id: string, companyId: string, serviceType: string, name: string, over: Record<string, unknown> = {}) => ({
    id, companyId, serviceType, name, description: 'Great for weddings', images: [{ url: 'https://a.com/x.jpg' }], pricing: { model: 'fixed', amount: 200, currency: 'JOD' },
    coverage: { cities: ['Amman'] }, rating: { avg: 4.5, count: 8 }, status: 'published', ...over,
  });
  const companyHitRow = { kind: 'company', id: '1', slug: 'royal', name: 'Royal Events', companyType: 'equipment_company', businessTypes: [], serviceCategoryId: null, equipmentActivity: null, city: 'Amman', governorate: 'Amman', serviceAreas: [], logo: '', tagline: 'Chairs and more', rating: 4.8, reviewCount: 20, link: '/companies/royal' };
  const searchSeen: unknown[] = [];
  const api = searchService({
    products: { list: async () => [] },
    companies: { searchProvider: { search: async (q: unknown) => { searchSeen.push(q); return [companyHitRow]; } }, listPublic: async () => [{ id: '1' }] },
    services: { listPublished: async () => [
      service('s1', '1', 'service', 'Wedding Planner'),
      service('s2', '1', 'catering', 'Taste Catering', { catering: { pricePerPerson: 12, minGuests: 10, maxGuests: 200, menu: [] } }),
      service('s3', '1', 'venue', 'Grand Hall', { venue: { capacity: { min: 50, max: 400 }, amenities: [], address: 'x', city: 'Irbid' } }),
      service('s4', '9', 'service', 'Suspended company service'),
    ] },
  });
  const all = await api.searchAll({ sort: 'rating' });
  assert.deepEqual(all.failed, []);
  assert.deepEqual(all.hits.map((h) => h.kind).sort(), ['catering', 'company', 'service', 'venue']);
  assert.ok(!all.hits.some((h) => h.id === 's4'), 'a service of a company that is not approved is not listed');
  const byId = Object.fromEntries(all.hits.map((h) => [h.id, h]));
  assert.equal(byId['s2'].price, 12, 'catering is compared by its price per person');
  assert.equal(byId['s3'].city, 'Irbid');
  assert.deepEqual(byId['s1'].link, ['/services', 's1']);
  assert.deepEqual(byId['1'].link, ['companies', 'royal']);
  assert.equal(byId['1'].price, null, 'a company has no price');
  assert.deepEqual((await api.searchAll({ text: 'hall' })).hits.filter((h) => h.kind !== 'company').map((h) => h.id), ['s3']);
  assert.deepEqual((await api.searchAll({ minPrice: 100, maxPrice: 300 })).hits.filter((h) => h.kind === 'service').map((h) => h.id), ['s1']);
  assert.ok(searchSeen.length >= 3);
});

test('SRCH-01: a registered provider replaces the built-in source of its kind (no double results)', async () => {
  const dana: SearchProvider = { kind: 'service', search: async () => [hit({ id: 'dana-1', title: 'Dana service' })] };
  const api = searchService({ providers: [dana], services: { listPublished: async () => { throw new Error('must not be read'); } } });
  const result = await api.searchAll();
  assert.deepEqual(result.hits.map((h) => h.id), ['dana-1']);
  assert.deepEqual(result.failed, []);
});

test('PROD-13: a photo is an http(s) link or a compressed photo data address; nothing else', () => {
  for (const ok of ['https://example.com/a.jpg', 'http://cdn.example.org/x?y=1', 'data:image/png;base64,AAA', 'data:image/jpeg;base64,////', 'data:image/webp;base64,AA=='])
    assert.equal(isImageUrl(ok), true, ok);
  for (const bad of ['', 'javascript:alert(1)', 'data:image/gif;base64,AAA', 'data:image/png;base64,not base64!', `data:image/jpeg;base64,${'A'.repeat(50_000)}`, 'file:///c:/a.png', 'ftp://a.com/x', 'https://localhost/a', 'not a link'])
    assert.equal(isImageUrl(bad), false, bad);
  assert.equal(imageLinksError([{ url: 'https://a.com/1.jpg', alt: '' }]), '');
  assert.match(imageLinksError([{ url: 'https://a.com/1.jpg', alt: '' }, { url: 'HTTPS://a.com/1.jpg', alt: '' }]), /twice/);
  assert.match(imageLinksError(Array.from({ length: 9 }, (_, i) => ({ url: `https://a.com/${i}.jpg`, alt: '' }))), /at most 8/);
  // Products also take photos chosen from the computer (small JPEG data addresses), at most 4; other pages still take links only.
  const up = (n: number) => ({ url: 'data:image/jpeg;base64,' + 'A'.repeat(n * 4), alt: '' });
  assert.match(imageLinksError([up(1)]), /http/, 'links only by default');
  assert.equal(imageLinksError([up(1), { url: 'https://a.com/1.jpg', alt: '' }], 8, true), '');
  assert.match(imageLinksError([up(1), up(2), up(3), up(4), up(5)], 8, true), /at most 4/);
  assert.match(imageLinksError([{ url: 'data:image/svg+xml;base64,AAAA', alt: '' }], 8, true), /computer or a link/);
  assert.deepEqual(tidyImageLinks([{ url: ' https://a.com/1.jpg ', alt: ' ' }], ' Chair '), [{ url: 'https://a.com/1.jpg', alt: 'Chair' }]);
});

const table = chair({ id: '2', name: 'Round Table', sale: { price: 90, currency: 'JOD' }, stock: { forSale: 4, forRent: 4 } });
const own = [chair(), table];

test('PROD-12: package form rules and the record it saves', () => {
  const draft = { ...emptyPackageDraft(), name: 'Banquet set', description: 'A table with ten chairs for a banquet', items: [{ productId: '1', quantity: 10 }, { productId: '2', quantity: 1 }] };
  assert.deepEqual(validatePackage(draft, own, '1'), {});
  assert.match(validatePackage({ ...draft, items: [{ productId: '1', quantity: 1 }] }, own, '1')['items'], /at least 2/);
  assert.match(validatePackage({ ...draft, items: [{ productId: '1', quantity: 1 }, { productId: '' , quantity: 1 }] }, own, '1')['items'], /Choose a product/);
  assert.match(validatePackage({ ...draft, items: [{ productId: '1', quantity: 1 }, { productId: '1', quantity: 2 }] }, own, '1')['items'], /twice/);
  assert.match(validatePackage({ ...draft, items: [{ productId: '1', quantity: 1 }, { productId: '2', quantity: 1 }] }, own, '9')['items'], /another company/);
  assert.match(validatePackage({ ...draft, photoUrl: 'javascript:1' }, own, '1')['photo'], /chosen from your device/);
  const record = buildPackageRecord(draft, '1', own) as Record<string, unknown>;
  assert.equal(record['isPackage'], true);
  assert.deepEqual(record['package'], { items: [{ productId: '1', quantity: 10 }, { productId: '2', quantity: 1 }] });
  assert.equal(record['offerType'], 'both');
  assert.equal(record['sale'], null, 'no stored price');
  assert.equal(record['rental'], null);
  assert.deepEqual(record['stock'], { forSale: 0, forRent: 0 }, 'no stored stock');
  assert.equal(record['categoryId'], '8');
  assert.equal(packageOfferType([{ productId: '1', quantity: 1 }, { productId: '3', quantity: 1 }], own), null, 'an unknown product');
});

test('PROD-12: ProductService hides packages from list() and returns them from listPackages()', async () => {
  const draft = { ...emptyPackageDraft(), name: 'Banquet set', description: 'A table with ten chairs', items: [{ productId: '1', quantity: 1 }, { productId: '2', quantity: 1 }] };
  const pack = { ...chair({ id: '9' }), ...buildPackageRecord(draft, '1', own) } as unknown as Product;
  const http = { get: () => ({ subscribe: (o: { next: (v: unknown) => void }) => { o.next([chair(), table, pack]); return { unsubscribe() { /* none */ } }; } }) };
  const { HttpClient } = await import('@angular/common/http');
  const injector = Injector.create({ providers: [{ provide: HttpClient, useValue: http }, { provide: ProductService, useClass: ProductService, deps: [] }] });
  const service = injector.get(ProductService);
  assert.deepEqual((await service.list()).map((p) => p.id), ['1', '2']);
  assert.deepEqual((await service.listPackages()).map((p) => p.id), ['9']);
  assert.deepEqual((await service.listPackagesByCompany('2')).map((p) => p.id), []);
  assert.equal(packageToDraft(pack).items.length, 2);
});

test('PROD-12: the editor previews from the engine and refuses a stale save', async () => {
  const written: unknown[] = [];
  const saved = { ...chair({ id: '9', updatedAt: 'T1' }), isPackage: true, package: { items: [{ productId: '1', quantity: 2 }, { productId: '2', quantity: 1 }] } } as unknown as Product;
  const api = {
    listPackagesByCompany: async () => [saved], getById: async () => ({ ...saved, updatedAt: 'T2' }),
    create: async (r: unknown) => { written.push(r); return saved; }, update: async (_id: string, r: unknown) => { written.push(r); return saved; }, remove: async () => undefined,
  };
  const editor = new PackageEditor(api as never, { success: () => undefined }, () => '1', () => own);
  editor.openAdd();
  editor.draft = { ...editor.draft, name: 'Banquet set', description: 'A table with chairs for a banquet', items: [{ productId: '1', quantity: 2 }, { productId: '2', quantity: 1 }] };
  const preview = editor.preview!;
  assert.equal(preview.salePrice, 154, '2 x 32 + 1 x 90');
  assert.equal(preview.dailyPrice, 7.5, '2 x 2.5 + 1 x 2.5');
  assert.equal(preview.saleAvailable, 4, 'limited by the 4 tables (min of 10/2 and 4/1)');
  await editor.save();
  assert.equal(written.length, 1);
  editor.openEdit(saved);
  await editor.save();
  assert.match(editor.error, /changed after you opened it/);
  assert.equal(written.length, 1, 'a stale package is not overwritten');
});
