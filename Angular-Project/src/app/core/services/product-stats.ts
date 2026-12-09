import type { Product } from '../models/product.model';
import { LOW_STOCK_LIMIT, OUT_RENTAL_STATUSES, SOLD_ORDER_STATUSES } from './stock-rules';

/**
 * PROD-09: product statistics and the "top requested" list, as plain functions over orders and rentals.
 * Dashboards and reports (Sara's company and admin pages, Yaqeen's financial reports) read them from here.
 *
 * "Requested" uses the same rule as the transaction reports: every order that is not cancelled and every rental that is
 * neither cancelled nor rejected counts, so a request that is still waiting for the company is included. "Sold" and
 * "rented now" use the stock rules: sold = confirmed, shipped, delivered, completed orders; rented now = delivered or
 * overdue rentals (the units are with the customer).
 */
export const NOT_REQUESTED_ORDER_STATUSES: readonly string[] = ['cancelled'];
export const NOT_REQUESTED_RENTAL_STATUSES: readonly string[] = ['cancelled', 'rejected'];

export interface StatsOrder {
  status: string;
  createdAt?: string;
  items: { productId: string; nameSnapshot?: string; quantity: number }[];
}

export interface StatsRental {
  status: string;
  productId: string;
  quantity: number;
  period: { startDate: string; endDate: string };
  productSnapshot?: { name: string };
}

export interface ProductStat {
  productId: string;
  name: string;
  companyId: string;
  categoryId: string;
  /** Orders and rentals that count as requests, and the units on them. */
  orderRequests: number;
  rentalRequests: number;
  requests: number;
  unitsOrdered: number;
  unitsRentRequested: number;
  /** Units asked for in total (ordered + requested for rent). The top-requested list is sorted by this. */
  unitsRequested: number;
  unitsSold: number;
  unitsRentedNow: number;
  /** Unit-days on rental requests: quantity x days (end minus start). */
  rentalUnitDays: number;
  stockForSale: number;
  stockForRent: number;
  outOfStock: boolean;
  lowStock: boolean;
  /** PROD-10: archived products keep their history here but are never flagged and never listed as most requested. */
  archived: boolean;
}

export interface ProductStatsSummary {
  products: number;
  unitsRequested: number;
  unitsSold: number;
  unitsRentedNow: number;
  stockForSale: number;
  stockForRent: number;
  outOfStock: number;
  lowStock: number;
}

export interface StatsOptions {
  /** Only requests created or starting on or after this day (YYYY-MM-DD). Orders use createdAt, rentals their start date. */
  since?: string;
  /** Only this company's products. */
  companyId?: string;
}

const DAY = 86_400_000;
const days = (period: { startDate: string; endDate: string }): number => Math.max(0, Math.round((Date.parse(period.endDate) - Date.parse(period.startDate)) / DAY));
const wholeUnits = (value: number): number => (Number.isSafeInteger(value) && value > 0 ? value : 0);

/** One row per product in `products`, in the order given. Orders and rentals of unknown products are ignored. */
export function buildProductStats(products: readonly Product[], orders: readonly StatsOrder[], rentals: readonly StatsRental[], options: StatsOptions = {}): ProductStat[] {
  const rows = new Map<string, ProductStat>();
  for (const p of products) {
    if (options.companyId && p.companyId !== options.companyId) continue;
    const archived = p.status === 'archived';
    const offered = { sale: !!p.sale, rent: !!p.rental };
    const forSale = offered.sale ? p.stock.forSale : 0;
    const forRent = offered.rent ? p.stock.forRent : 0;
    const pools = [offered.sale ? forSale : null, offered.rent ? forRent : null].filter((n): n is number => n !== null);
    rows.set(p.id, {
      productId: p.id, name: p.name, companyId: p.companyId, categoryId: p.categoryId,
      orderRequests: 0, rentalRequests: 0, requests: 0, unitsOrdered: 0, unitsRentRequested: 0, unitsRequested: 0,
      unitsSold: 0, unitsRentedNow: 0, rentalUnitDays: 0, stockForSale: forSale, stockForRent: forRent,
      // same as the inventory page: out = nothing to sell or rent; low = some stock, but a pool offered is at the limit or below
      archived,
      outOfStock: !archived && pools.every((n) => n <= 0),
      lowStock: !archived && pools.some((n) => n > 0) && pools.some((n) => n <= LOW_STOCK_LIMIT),
    });
  }

  const since = options.since ?? '';
  for (const order of orders) {
    if (NOT_REQUESTED_ORDER_STATUSES.includes(order.status)) continue;
    if (since && (order.createdAt ?? '').slice(0, 10) < since) continue;
    const sold = SOLD_ORDER_STATUSES.includes(order.status);
    const touched = new Set<string>();
    for (const item of order.items) {
      const row = rows.get(item.productId);
      const units = wholeUnits(item.quantity);
      if (!row || !units) continue;
      row.unitsOrdered += units;
      if (sold) row.unitsSold += units;
      touched.add(item.productId);
    }
    for (const id of touched) rows.get(id)!.orderRequests += 1;
  }

  for (const rental of rentals) {
    if (NOT_REQUESTED_RENTAL_STATUSES.includes(rental.status)) continue;
    if (since && rental.period.startDate < since) continue;
    const row = rows.get(rental.productId);
    const units = wholeUnits(rental.quantity);
    if (!row || !units) continue;
    row.rentalRequests += 1;
    row.unitsRentRequested += units;
    row.rentalUnitDays += units * days(rental.period);
    if (OUT_RENTAL_STATUSES.includes(rental.status)) row.unitsRentedNow += units;
  }

  for (const row of rows.values()) {
    row.requests = row.orderRequests + row.rentalRequests;
    row.unitsRequested = row.unitsOrdered + row.unitsRentRequested;
  }
  return [...rows.values()];
}

/** The most requested products first: by units requested, then by number of requests, then by name. Products nobody asked for are left out. */
export function topRequested(stats: readonly ProductStat[], limit = 5): ProductStat[] {
  return stats.filter((row) => row.unitsRequested > 0 && !row.archived)
    .sort((a, b) => b.unitsRequested - a.unitsRequested || b.requests - a.requests || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, Math.floor(limit)));
}

export function summarize(stats: readonly ProductStat[]): ProductStatsSummary {
  const sum = (pick: (row: ProductStat) => number): number => stats.reduce((total, row) => total + pick(row), 0);
  return {
    products: stats.length, unitsRequested: sum((r) => r.unitsRequested), unitsSold: sum((r) => r.unitsSold), unitsRentedNow: sum((r) => r.unitsRentedNow),
    stockForSale: sum((r) => r.stockForSale), stockForRent: sum((r) => r.stockForRent),
    outOfStock: stats.filter((r) => r.outOfStock).length, lowStock: stats.filter((r) => r.lowStock).length,
  };
}
