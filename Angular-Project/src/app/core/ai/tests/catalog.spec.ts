// AiCatalogService reads the real marketplace services. A failed read must never look like an empty catalog.
import '@angular/compiler';
import { HttpErrorResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CompanyService } from '../../data/company.service';
import { OrderService } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { ProductService } from '../../services/product.service';
import { ServiceCatalogService } from '../../services/service-catalog.service';
import { AiCatalogService, CatalogUnavailableError, toListing } from '../services/ai-catalog.service';

const product = (id: string, companyId: string, status = 'published') => ({
  id, companyId, categoryId: '8', name: `Chair ${id}`, description: '', images: [], offerType: 'both', sale: { price: 12, currency: 'JOD' },
  rental: { dailyPrice: 1, weeklyPrice: null, deposit: 0, deliveryFee: 0, terms: [] }, stock: { forSale: 5, forRent: 20 }, condition: 'good',
  rating: { avg: 4, count: 2 }, status, isActive: true,
});

function catalog(over: { products?: () => Promise<unknown[]>; services?: () => Promise<unknown[]>; companies?: () => Promise<unknown[]>; rentals?: (id: string) => Promise<unknown[]> } = {}) {
  const injector = Injector.create({
    providers: [
      { provide: AiCatalogService, useClass: AiCatalogService, deps: [] },
      { provide: ProductService, useValue: { list: over.products ?? (async () => [product('p1', '1'), product('p2', '9'), product('p3', '1', 'draft')]) } },
      { provide: ServiceCatalogService, useValue: { listPublished: over.services ?? (async () => []) } },
      { provide: CompanyService, useValue: { listPublic: over.companies ?? (async () => [{ id: '1' }]) } },
      { provide: RentalService, useValue: { getByProduct: over.rentals ?? (async () => []), getByCustomer: async () => [] } },
      { provide: OrderService, useValue: { getByCustomer: async () => [] } },
    ],
  });
  return injector.get(AiCatalogService);
}

const http = (status: number) => new HttpErrorResponse({ status, url: 'https://example.test/x' });

test('the AI sees only published products of approved companies', async () => {
  const rows = await catalog().products();
  assert.deepEqual(rows.map((p) => p.id), ['p1'], 'p2 belongs to a company that is not approved, p3 is a draft');
});

test('HTTP 404 is reported as not-found, never as an empty catalog', async () => {
  await assert.rejects(catalog({ products: async () => { throw http(404); } }).products(), (e: unknown) => e instanceof CatalogUnavailableError && e.kind === 'not-found' && e.resource === 'products');
});

test('HTTP 500, 401 and network failures keep their own kind', async () => {
  for (const [status, kind] of [[500, 'server'], [401, 'unauthorized'], [403, 'unauthorized'], [0, 'network']] as const) {
    await assert.rejects(catalog({ products: async () => { throw http(status); } }).products(), (e: unknown) => e instanceof CatalogUnavailableError && e.kind === kind, String(status));
  }
});

test('a company list that fails also fails the catalog (approval cannot be skipped)', async () => {
  await assert.rejects(catalog({ companies: async () => { throw http(500); } }).products(), (e: unknown) => e instanceof CatalogUnavailableError && e.resource === 'companies');
});

test('services: rows without a name or a price are skipped, real prices are kept', async () => {
  const good = { id: 's1', companyId: '1', categoryId: '1', serviceType: 'venue', name: 'Hall', description: '', pricing: { model: 'fixed', amount: 500, currency: 'JOD' }, venue: { capacity: { min: 10, max: 200 }, city: 'Amman' }, coverage: { cities: [] } };
  const junk = { id: '10', companyId: '1' };
  const rows = await catalog({ services: async () => [good, junk] }).listings();
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0]!.price, rows[0]!.capacity, rows[0]!.location], [500, 200, 'Amman']);
  assert.equal(toListing(junk as never), null);
});

test('reservations: a failed rentals read throws instead of showing free stock', async () => {
  await assert.rejects(catalog({ rentals: async () => { throw http(500); } }).reservations('p1'), (e: unknown) => e instanceof CatalogUnavailableError && e.resource === 'rentals');
  assert.deepEqual(await catalog().reservations('p1'), []);
});
