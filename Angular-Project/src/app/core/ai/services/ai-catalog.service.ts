import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CompanyService } from '../../data/company.service';
import { OrderService } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { publicProducts, toAiProduct, toAiReservations } from '../../../members/abdallah/ai/ai-product-adapter';
import type { ServiceRecord } from '../../models/service.model';
import { ProductService } from '../../services/product.service';
import { ServiceCatalogService } from '../../services/service-catalog.service';
import { PRODUCT_CATEGORIES } from '../models/domain.models';
import type { Listing, OrderStatusRow, Product, Reservation } from '../models/domain.models';

type Row = Record<string, unknown>;
const s = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const n = (v: unknown): number => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);

export const toProduct = (r: Row): Product => ({
  id: s(r['id']),
  companyId: s(r['companyId']),
  name: s(r['name']),
  description: s(r['description']),
  category: PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === s(r['category']).toLowerCase()) ?? (s(r['category']) || 'Other'),
  image: Array.isArray(r['images']) ? s(r['images'][0]) : s(r['image']),
  offerType: r['offerType'] === 'sale' || r['offerType'] === 'both' ? r['offerType'] : 'rent',
  salePrice: n(r['salePrice']),
  rentPricePerDay: n(r['rentPricePerDay']),
  rentPricePerWeek: n(r['rentPricePerWeek']),
  quantity: n(r['quantity']),
  rentQuantity: n(r['rentQuantity'] ?? r['quantity']),
  deposit: n(r['deposit']),
  deliveryFee: n(r['deliveryFee']),
  condition: s(r['condition'], 'good'),
  rating: n(r['rating']),
  reviewCount: n(r['reviewCount']),
  sustainability: Array.isArray(r['sustainability']) ? r['sustainability'].join(', ') : s(r['sustainability']),
  rentalTerms: s(r['rentalTerms']),
  specs: r['specs'] && typeof r['specs'] === 'object' ? Object.entries(r['specs']).map(([k, v]) => `${k}: ${String(v)}`).join(', ') : '',
});

/** Why the live catalog could not be read. Never turned into an empty result: the AI must say "could not check", not "nothing found". */
export type CatalogFailure = 'not-found' | 'unauthorized' | 'server' | 'network' | 'invalid-data' | 'unknown';

export class CatalogUnavailableError extends Error {
  constructor(
    readonly resource: string,
    readonly kind: CatalogFailure,
    readonly status: number,
  ) {
    super(
      kind === 'not-found' ? `The ${resource} resource was not found (HTTP 404).`
      : kind === 'unauthorized' ? `The ${resource} resource refused the request (HTTP ${status}).`
      : kind === 'server' ? `The ${resource} resource failed on the server (HTTP ${status}).`
      : kind === 'network' ? `The ${resource} resource could not be reached.`
      : kind === 'invalid-data' ? `The ${resource} resource returned data in an unexpected shape.`
      : `The ${resource} resource could not be read.`,
    );
  }
}

function classify(resource: string, err: unknown): CatalogUnavailableError {
  if (err instanceof CatalogUnavailableError) return err;
  if (err instanceof HttpErrorResponse) {
    const k: CatalogFailure = err.status === 0 ? 'network' : err.status === 404 ? 'not-found' : err.status === 401 || err.status === 403 ? 'unauthorized' : err.status >= 500 ? 'server' : 'unknown';
    return new CatalogUnavailableError(resource, k, err.status);
  }
  return new CatalogUnavailableError(resource, 'unknown', -1);
}

const isRow = (r: unknown): r is { id: string; name: string } => !!r && typeof r === 'object' && typeof (r as Record<string, unknown>)['id'] === 'string' && typeof (r as Record<string, unknown>)['name'] === 'string';

/** A service record becomes a Listing only with real prices: nothing is guessed. Rows without the required fields are skipped (see the live-data audit). */
export function toListing(r: ServiceRecord): Listing | null {
  if (!isRow(r) || !r.pricing || !Number.isFinite(Number(r.pricing.amount))) return null;
  const price = r.catering && r.catering.pricePerPerson > 0 ? r.catering.pricePerPerson : n(r.pricing.amount);
  return {
    id: r.id,
    companyId: s(r.companyId),
    kind: s(r.serviceType, 'service'),
    name: r.name,
    description: s(r.description),
    category: s(r.categoryId),
    price,
    unit: r.catering && r.catering.pricePerPerson > 0 ? 'per_person' : s(r.pricing.model, 'fixed'),
    capacity: n(r.venue?.capacity?.max),
    location: s(r.venue?.city) || s(r.coverage?.cities?.[0]),
  };
}

/**
 * Read-only live data for AI grounding. It reads the SAME services the marketplace pages use (ProductService, ServiceCatalogService,
 * CompanyService, RentalService, OrderService), so the AI sees exactly what a customer sees: published items of approved companies only.
 * A failed read throws CatalogUnavailableError; it is never reported as an empty catalog.
 */
@Injectable({ providedIn: 'root' })
export class AiCatalogService {
  private readonly productService = inject(ProductService);
  private readonly serviceCatalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly rentals = inject(RentalService);
  private readonly orders = inject(OrderService);

  private async approvedCompanyIds(): Promise<Set<string>> {
    try {
      return new Set((await this.companies.listPublic()).map((c) => c.id));
    } catch (err) {
      throw classify('companies', err);
    }
  }

  async products(): Promise<Product[]> {
    const [rows, approved] = await Promise.all([
      this.productService.list().catch((err) => { throw classify('products', err); }),
      this.approvedCompanyIds(),
    ]);
    if (!Array.isArray(rows)) throw new CatalogUnavailableError('products', 'invalid-data', 200);
    return publicProducts(rows).filter((p) => approved.has(p.companyId)).map(toAiProduct).filter((p) => p.name);
  }

  async listings(): Promise<Listing[]> {
    const [rows, approved] = await Promise.all([
      this.serviceCatalog.listPublished().catch((err) => { throw classify('services', err); }),
      this.approvedCompanyIds(),
    ]);
    return rows.filter((r) => approved.has(s(r?.companyId))).map(toListing).filter((l): l is Listing => l !== null);
  }

  /**
   * Reservations of the given products (the rentals resource is read per product). Without ids: every rentable product the marketplace
   * shows. A failed read throws; it never counts as "no reservations".
   */
  async reservations(productIds?: string | string[]): Promise<Reservation[]> {
    const ids = productIds === undefined ? (await this.products()).filter((p) => p.offerType !== 'sale').map((p) => p.id) : Array.isArray(productIds) ? productIds : [productIds];
    const lists = await Promise.all([...new Set(ids)].map((id) => this.rentals.getByProduct(id).catch((err) => { throw classify('rentals', err); })));
    return toAiReservations(lists.flat().filter((r) => !!r.period));
  }

  /** Only the signed-in user's own orders and rentals. */
  async myOrders(userId: string): Promise<OrderStatusRow[]> {
    const [orders, rentals] = await Promise.all([
      this.orders.getByCustomer(userId).catch((err) => { throw classify('orders', err); }),
      this.rentals.getByCustomer(userId).catch((err) => { throw classify('rentals', err); }),
    ]);
    return [
      ...orders.map((o) => ({ number: s(o.orderNumber, s(o.id)), status: s(o.status), total: n(o.pricing?.total) })),
      ...rentals.map((r) => ({ number: s(r.rentalNumber, s(r.id)), status: s(r.status), total: n(r.pricing?.total) })),
    ];
  }
}
