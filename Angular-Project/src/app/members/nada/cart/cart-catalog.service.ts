import { bufferOfProduct } from '../../../core/integration/equipment-calendar';
import { Injectable, inject } from '@angular/core';
import type { CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';
import { CompanyService } from '../../../core/data/company.service';
import { ProductService } from '../../../core/services/product.service';
import { availableQuantity, rentalDateError } from '../../../features/customer/rentals/rental-estimate';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../../features/customer/rentals/rental.service';
import { toCartProduct } from '../../abdallah/products/cart-product';
import { ENSEMBLE_CATALOG, ENSEMBLE_RENTAL_AVAILABILITY } from '../team-integrations';
import type { CartProduct } from '../team-integrations';

export interface CheckedCartLine {
  product?: CartProduct;
  supplier?: { id: string; name: string };
  rentalTerms?: NonNullable<Product['rental']>;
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
  private readonly rentals = inject(RentalService);

  async check(items: CartLine[]): Promise<Map<string, CheckedCartLine>> {
    const catalog = this.catalog;
    const approvedCompanies = items.length
      ? this.companies.listPublic().then(rows => new Map(rows.map(row => [row.id, row.name])))
      : Promise.resolve(new Map<string, string>());
    const quantities = new Map<string, number>();
    for (const item of items) {
      if (item.mode === 'buy') quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const products = new Map<string, Promise<CartProduct | null>>();
    const records = new Map<string, Promise<Product | null>>();
    const reservations = new Map<string, Promise<RentalRecord[]>>();
    const checks = await Promise.all(items.map(async (item): Promise<[string, CheckedCartLine]> => {
      try {
        if (!products.has(item.productId)) {
          const record = this.productService.getById(item.productId);
          records.set(item.productId, record);
          const product = catalog ? catalog.product(item.productId) :
            Promise.all([record, approvedCompanies]).then(([listing, approved]) =>
              listing && approved.has(listing.companyId) ? toCartProduct(listing) : null);
          products.set(item.productId, product);
        }
        const [checked, record, approved] = await Promise.all([
          this.checkLine(item, items, quantities, products, records, reservations), records.get(item.productId), approvedCompanies,
        ]);
        const supplierName = record && approved.get(record.companyId);
        // a supplier that is not approved (or was suspended since) blocks the line here, as it blocks the checkout
        const supplierGone = !!record && !supplierName && checked.status === 'ready';
        return [item.lineId, {
          ...checked,
          ...(supplierGone ? { status: 'unavailable' as const, message: 'This supplier is not available right now.' } : {}),
          supplier: record && supplierName ? { id: record.companyId, name: supplierName } : undefined,
          rentalTerms: checked.product ? record?.rental ?? undefined : undefined,
        }] as const;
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
    records: Map<string, Promise<Product | null>>,
    reservations: Map<string, Promise<RentalRecord[]>>,
  ): Promise<CheckedCartLine> {
    const product = await products.get(item.productId);
    if (!product) return { status: 'unavailable', message: 'This product is no longer available.' };
    const listing = await records.get(item.productId);
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      return { product, status: 'unavailable', message: 'Enter a positive whole quantity.' };
    }
    const price = item.mode === 'buy' ? product.salePrice : product.dailyRentalPrice;
    if (price === undefined || !Number.isFinite(price) || price < 0 ||
        (item.mode === 'buy' && listing?.offerType === 'rent')) {
      return { product, status: 'unavailable', message: 'This offer is no longer available.' };
    }
    if (item.mode === 'buy' && (quantities.get(item.productId) ?? 0) > product.saleStock) {
      return { product, price, status: 'unavailable', message: 'There are not enough units in stock.' };
    }
    if (item.mode === 'rent') {
      if (!item.rental || item.quantity > product.rentalStock) {
        return { product, price, status: 'unavailable', message: 'This quantity cannot be rented.' };
      }
      const { startDate, endDate } = item.rental;
      if (!listing?.rental || listing.offerType === 'sale') {
        return { product, price, status: 'unavailable', message: 'This rental offer is no longer available.' };
      }
      const dateError = rentalDateError(listing.rental, startDate, endDate);
      if (dateError) return { product, price, status: 'unavailable', message: dateError };
      if (!reservations.has(item.productId)) reservations.set(item.productId, this.rentals.getByProduct(item.productId));
      const existing = await reservations.get(item.productId) ?? [];
      const otherLines = items.flatMap(line => line.lineId !== item.lineId && line.productId === item.productId &&
          line.mode === 'rent' && line.rental ? [{ quantity: line.quantity, status: 'pending', period: line.rental }] : []);
      const units = availableQuantity(product.rentalStock, [...existing, ...otherLines], startDate, endDate, bufferOfProduct(listing));
      if (item.quantity > units || (this.availability &&
          !await this.availability.isAvailable(item.productId, startDate, endDate, item.quantity))) {
        return { product, price, status: 'unavailable', message: 'This rental is unavailable for the selected dates.' };
      }
    }
    return { product, price, status: 'ready' };
  }
}
