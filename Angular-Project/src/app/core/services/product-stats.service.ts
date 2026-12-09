import { Injectable, inject } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { buildProductStats, summarize, topRequested } from './product-stats';
import type { ProductStat, ProductStatsSummary, StatsOptions } from './product-stats';
import { ProductService } from './product.service';

export interface CompanyProductStats {
  stats: ProductStat[];
  top: ProductStat[];
  summary: ProductStatsSummary;
}

/**
 * PROD-09: the statistics feed for a company's dashboards and reports. It reads the company's products, orders and
 * rentals through their owners' services and calculates everything with the functions in product-stats.ts.
 * Reports that already hold their own orders and rentals can call buildProductStats() and topRequested() directly.
 */
@Injectable({ providedIn: 'root' })
export class ProductStatsService {
  private readonly products = inject(ProductService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  async forCompany(companyId: string, options: Omit<StatsOptions, 'companyId'> & { limit?: number } = {}): Promise<CompanyProductStats> {
    const [products, orders, rentals] = await Promise.all([this.products.listByCompany(companyId), this.orders.getByCompany(companyId), this.rentals.getByCompany(companyId)]);
    const stats = buildProductStats(products, orders, rentals, { companyId, since: options.since });
    return { stats, top: topRequested(stats, options.limit ?? 5), summary: summarize(stats) };
  }

  /** The most requested products of a company. */
  async topRequested(companyId: string, limit = 5, options: Omit<StatsOptions, 'companyId'> = {}): Promise<ProductStat[]> {
    return (await this.forCompany(companyId, { ...options, limit })).top;
  }
}
