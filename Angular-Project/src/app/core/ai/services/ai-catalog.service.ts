import { Injectable, inject } from '@angular/core';
import { MockApiService } from '../../data/mock-api.service';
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

/**
 * Read-only live data for AI grounding. A resource that does not exist yet yields no rows, and the
 * features then say that nothing was found; nothing is ever made up to fill the gap.
 */
@Injectable({ providedIn: 'root' })
export class AiCatalogService {
  private readonly api = inject(MockApiService);

  private async rows(resource: string): Promise<Row[]> {
    return (await this.api.list<Row>(resource)).filter((r) => !!r && typeof r['id'] === 'string' && r['status'] !== 'suspended' && r['status'] !== 'draft');
  }

  async products(): Promise<Product[]> {
    return (await this.rows('products')).map(toProduct).filter((p) => p.name);
  }

  async listings(): Promise<Listing[]> {
    return (await this.rows('services'))
      .map((r) => ({
        id: s(r['id']), companyId: s(r['companyId']), kind: s(r['kind'], 'service'), name: s(r['name']), description: s(r['description']),
        category: s(r['category']), price: n(r['price']), unit: s(r['unit'], 'fixed'), capacity: n(r['capacity']), location: s(r['location']),
      }))
      .filter((l) => l.name);
  }

  async reservations(): Promise<Reservation[]> {
    return (await this.api.list<Row>('rentals')).map((r) => ({ productId: s(r['productId']), quantity: n(r['quantity']), start: s(r['start']), end: s(r['end']), status: s(r['status']) }));
  }

  /** Only the signed-in user's own orders and rentals. */
  async myOrders(userId: string): Promise<OrderStatusRow[]> {
    const [orders, rentals] = await Promise.all([this.api.list<Row>('orders'), this.api.list<Row>('rentals')]);
    return [...orders, ...rentals].filter((r) => r['userId'] === userId).map((r) => ({ number: s(r['number'], s(r['id'])), status: s(r['status']), total: n(r['total']) }));
  }
}
