import { Injectable, inject } from '@angular/core';
import type { Product } from '../models/product.model';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { ProductService } from './product.service';
import { adjustmentLines, alreadyApplied, appendAdjustments, automaticReason, newRequestId } from './stock-adjustments';
import { bufferOfProduct } from '../integration/equipment-calendar';
import { applyStockChange, applyStockCount, LOW_STOCK_LIMIT, lowStockAlerts, rentStockError, todayInAmman } from './stock-rules';
import type { StockMode } from './stock-rules';

/** O19: who changes the stock, why, and the id that makes one adjustment apply only once. */
export interface StockChangeInfo {
  byUserId: string;
  reason: string;
  requestId: string;
  expectedStock?: { forSale: number; forRent: number };
}

export type { StockMode } from './stock-rules';
export { LOW_STOCK_LIMIT } from './stock-rules';

/**
 * INV-02: change and read product stock. Sale stock (stock.forSale) and rental stock (stock.forRent) are separate pools:
 * a change in one never touches the other. The numbers themselves are worked out in stock-rules.ts.
 * INV-03: when a change takes a pool down to the low-stock limit (or to zero), the company owner gets a `low_stock`
 * alert through NotificationService (catalogue: members/sara/INTEGRATION.md). A failed alert never blocks the stock change.
 * Limit of MockAPI: a stock change cannot be atomic. Two people can read the same number and both write. So every
 * change reads the product again right before it writes, refuses to go below zero, and shows the error to the user.
 */
@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly products = inject(ProductService);
  private readonly rentals = inject(RentalService);
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);

  /**
   * Sets both stock numbers (the owner counted the shelves). Rental stock cannot drop below what active rentals need.
   * O19: with `info`, the change is recorded in the product's stock history, and a request id that is already in the history is
   * ignored (the product is returned unchanged), so a double click or a retry cannot apply the same adjustment twice.
   */
  async set(id: string, forSale: number, forRent: number, info?: StockChangeInfo): Promise<Product> {
    const current = await this.read(id);
    if (info && alreadyApplied(current.stockAdjustments, info.requestId)) return current;
    if (info?.expectedStock && (current.stock.forSale !== info.expectedStock.forSale || current.stock.forRent !== info.expectedStock.forRent)) {
      throw new Error('Stock changed since you opened this form. Reload inventory and review the latest numbers.');
    }
    const next = applyStockCount({ ...current.stock, quantity: current.quantity, availableQuantity: current.availableQuantity }, forSale, forRent);
    if (forRent < current.stock.forRent) await this.assertRentStock(id, forRent, bufferOfProduct(current));
    const lines = adjustmentLines(current.stock, next, { byUserId: info?.byUserId ?? 'system', reason: info?.reason ?? 'Stock counted', requestId: info?.requestId ?? newRequestId('system'), source: 'count', at: new Date().toISOString() });
    const saved = await this.products.update(id, { stock: { forSale: next.forSale, forRent: next.forRent }, quantity: next.quantity, availableQuantity: next.availableQuantity, isAvailable: next.isAvailable, ...(lines.length ? { stockAdjustments: appendAdjustments(current.stockAdjustments, lines) } : {}) });
    await this.alertLowStock(current, saved);
    return saved;
  }

  /** Throws when `forRent` units would not cover the active rentals of the product (pending, approved, delivered, overdue). */
  async assertRentStock(id: string, forRent: number, bufferDays = 0): Promise<void> {
    let reservations;
    try {
      reservations = await this.rentals.getByProduct(id);
    } catch {
      throw new Error('The active rentals could not be checked. Please try again.');
    }
    const message = rentStockError(forRent, reservations, id, todayInAmman(), bufferDays);
    if (message) throw new Error(message);
  }

  /** An approved order takes units from sale stock; a rental request takes them from rental stock. */
  reduce(id: string, mode: StockMode, units: number, info?: StockChangeInfo): Promise<Product> {
    return this.change(id, mode, -units, info);
  }

  /** A cancelled order or a returned rental gives the units back. */
  restore(id: string, mode: StockMode, units: number, info?: StockChangeInfo): Promise<Product> {
    return this.change(id, mode, units, info);
  }

  isLow(product: Product): boolean {
    if (product.status === 'archived') return false; // an archived product is off the market, so it has nothing to restock
    const stock = [product.sale ? product.stock.forSale : null, product.rental ? product.stock.forRent : null].filter((n): n is number => n !== null);
    return stock.some((n) => n <= LOW_STOCK_LIMIT);
  }

  private async change(id: string, mode: StockMode, delta: number, info?: StockChangeInfo): Promise<Product> {
    const current = await this.read(id); // read again right before writing
    if (info && alreadyApplied(current.stockAdjustments, info.requestId)) return current;
    const next = applyStockChange({ ...current.stock, quantity: current.quantity, availableQuantity: current.availableQuantity }, mode, delta);
    const lines = adjustmentLines(current.stock, next, { byUserId: info?.byUserId ?? 'system', reason: info?.reason ?? automaticReason(mode, delta), requestId: info?.requestId ?? newRequestId('system'), source: mode === 'sale' ? 'order' : 'rental', at: new Date().toISOString() });
    const saved = await this.products.update(id, { stock: { forSale: next.forSale, forRent: next.forRent }, quantity: next.quantity, availableQuantity: next.availableQuantity, isAvailable: next.isAvailable, ...(lines.length ? { stockAdjustments: appendAdjustments(current.stockAdjustments, lines) } : {}) });
    await this.alertLowStock(current, saved);
    return saved;
  }

  /** INV-03: tells the company owner that a pool ran low. Best effort: any failure is ignored, the stock change already succeeded. */
  private async alertLowStock(before: Product, after: Product): Promise<void> {
    try {
      if (after.status === 'archived') return; // PROD-10: no alerts for products that are off the market
      const alerts = lowStockAlerts(before.stock, after.stock, { sale: !!after.sale, rent: !!after.rental });
      if (!alerts.length) return;
      const company = await this.companies.getById(after.companyId);
      if (!company?.ownerUserId) return;
      for (const alert of alerts) {
        await this.notifications.notifyUser(
          company.ownerUserId, 'low_stock', 'Low stock',
          `${after.name} has ${alert.units} available ${alert.pool === 'sale' ? 'for sale' : 'for rent'}.`,
          '/dashboard/company/inventory', { type: 'product', refId: after.id },
        );
      }
    } catch {
      /* the alert is optional */
    }
  }

  private async read(id: string): Promise<Product> {
    const product = await this.products.getById(id);
    if (!product) throw new Error('This product no longer exists.');
    return product;
  }
}
