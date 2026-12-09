import { Injectable, inject } from '@angular/core';
import type { CartLine } from '../../../core/models/cart.model';
import { CompanyService } from '../../../core/data/company.service';
import { ProductService } from '../../../core/services/product.service';
import { toCartProduct } from '../../abdallah/products/cart-product';
import { ENSEMBLE_CATALOG, ENSEMBLE_RENTAL_AVAILABILITY } from '../team-integrations';
import type { CartProduct } from '../team-integrations';

export interface CheckedCartLine {
  product?: CartProduct;
  price?: number;
  status: 'ready' | 'unverified' | 'unavailable';
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class CartCatalogService {
  private readonly catalog = inject(ENSEMBLE_CATALOG, { optional: true });
  private readonly availability = inject(ENSEMBLE_RENTAL_AVAILABILITY, { optional: true });
  private readonly productService = inject(ProductService);
  private readonly companies = inject(CompanyService);

  async check(items: CartLine[]): Promise<Map<string, CheckedCartLine>> {
    const catalog = this.catalog;
    const approvedCompanies = !catalog && items.length
      ? this.companies.listPublic().then(rows => new Set(rows.map(row => row.id)))
      : null;
    const quantities = new Map<string, number>();
    for (const item of items) {
      if (item.mode === 'buy') quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const products = new Map<string, Promise<CartProduct | null>>();
    const checks = await Promise.all(items.map(async (item) => {
      try {
        if (!products.has(item.productId)) {
          const product = catalog ? catalog.product(item.productId) :
            Promise.all([this.productService.getById(item.productId), approvedCompanies]).then(([record, approved]) =>
              record && approved?.has(record.companyId) ? toCartProduct(record) : null);
          products.set(item.productId, product);
        }
        return [item.lineId, await this.checkLine(item, items, quantities, products)] as const;
      } catch {
        return [item.lineId, { status: 'unverified', message: 'Availability could not be checked. Please retry.' }] as const;
      }
    }));
    return new Map(checks);
  }

  private async checkLine(
    item: CartLine,
    items: CartLine[],
    quantities: Map<string, number>,
    products: Map<string, Promise<CartProduct | null>>,
  ): Promise<CheckedCartLine> {
    const product = await products.get(item.productId);
    if (!product) return { status: 'unavailable', message: 'This product is no longer available.' };
    const price = item.mode === 'buy' ? product.salePrice : product.dailyRentalPrice;
    if (price === undefined || !Number.isFinite(price) || price < 0) {
      return { product, status: 'unavailable', message: 'This offer is no longer available.' };
    }
    if (item.mode === 'buy' && (quantities.get(item.productId) ?? 0) > product.saleStock) {
      return { product, price, status: 'unavailable', message: 'There are not enough units in stock.' };
    }
    if (item.mode === 'rent') {
      if (!item.rental || item.quantity > product.rentalStock) {
        return { product, price, status: 'unavailable', message: 'This quantity cannot be rented.' };
      }
      if (!this.availability) return { product, price, status: 'unverified' };
      const { startDate, endDate } = item.rental;
      const overlapping = items.filter((line) => line.productId === item.productId && line.mode === 'rent' &&
        line.rental && line.rental.startDate < endDate && line.rental.endDate > startDate);
      const borders = [...new Set([
        startDate, endDate,
        ...overlapping.flatMap((line) => line.rental ? [line.rental.startDate, line.rental.endDate] : [])
          .filter((date) => date > startDate && date < endDate),
      ])].sort();
      const available = await Promise.all(borders.slice(0, -1).map(async (start, index) => {
        const end = borders[index + 1];
        const quantity = overlapping.reduce((sum, line) => sum + (line.rental &&
            line.rental.startDate < end && line.rental.endDate > start ? line.quantity : 0), 0);
        return quantity <= product.rentalStock &&
          await this.availability!.isAvailable(item.productId, start, end, quantity);
      }));
      if (!available.every(Boolean)) return { product, price, status: 'unavailable', message: 'This rental is unavailable for the selected dates.' };
    }
    return { product, price, status: 'ready' };
  }
}
