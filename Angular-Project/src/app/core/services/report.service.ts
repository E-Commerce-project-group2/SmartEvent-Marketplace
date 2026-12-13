import { Injectable, InjectionToken, inject } from '@angular/core';
import { CompanyService } from '../data/company.service';
import { UserService } from '../data/user.service';
import { ProductService } from './product.service';
import { BookingService } from './booking.service';
import { ServiceCatalogService } from './service-catalog.service';
import { TransactionReportDataService } from './transaction-report-data.service';
import { DeliveryApiService } from '../../members/dana/delivery/delivery-api.service';
import { DeliveryCycleService } from '../integration/delivery-cycle.service';
import { deliveryReport } from '../integration/delivery-report';
import type { Product } from '../models/product.model';

export interface ReportMetric {
  label: string;
  value: number | null;
  currency?: 'JOD';
}

export interface DashboardReport {
  metrics: ReportMetric[];
  breakdown: ReportMetric[];
  unavailable: string[];
  topProducts: { label: string; quantity: number; productId?: string; imageUrl?: string }[] | null;
  topProductsTitle: string;
  revenueByMonth: { month: string; sales: number | null; rentals: number | null }[];
  serviceProviderCharts?: { title: string; metrics: ReportMetric[]; type: 'donut' | 'bars' }[];
}

/** Reporting projections from the resource owners. Revenue inputs contain recognized revenue in JOD. */
export const REPORT_ACTIVITY = new InjectionToken<{
  serviceCount?(companyId?: string): Promise<number>;
  orders?(companyId?: string): Promise<ReportSale[]>;
  rentals?(companyId?: string): Promise<ReportRental[]>;
  bookingCount?(companyId?: string): Promise<number>;
}>('Report activity sources');

export interface ReportSale {
  month: string; // YYYY-MM of recognition
  revenue: number;
  items: { productId: string; name: string; revenue: number; requestedQuantity?: number }[];
}

export interface ReportRental {
  month: string;
  revenue: number;
  currentlyRentedQuantity: number;
  requestedItems?: { productId: string; name: string; requestedQuantity: number }[];
}

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  private readonly products = inject(ProductService);
  private readonly activity = inject(REPORT_ACTIVITY, { optional: true });
  private readonly transactions = inject(TransactionReportDataService);
  private readonly services = inject(ServiceCatalogService);
  private readonly bookings = inject(BookingService);
  private readonly deliveryApi = inject(DeliveryApiService);
  private readonly deliveryCycle = inject(DeliveryCycleService);

  async platform(): Promise<DashboardReport> {
    const [users, companies, products, activity] = await Promise.allSettled([
      this.users.list(), this.companies.listAll(), this.products.list(), this.activityFor(),
    ]);
    const accountRows = users.status === 'fulfilled' ? users.value : null;
    const companyRows = companies.status === 'fulfilled' ? companies.value : null;
    const productRows = products.status === 'fulfilled' ? products.value : null;
    const activityReport = activity.status === 'fulfilled' ? activity.value : summarizeActivity(null, null, null, null);
    const metrics: ReportMetric[] = [
      { label: 'Users', value: accountRows?.length ?? null },
      { label: 'Customers', value: accountRows?.filter((user) => user.role === 'customer').length ?? null },
      { label: 'Companies', value: companyRows?.length ?? null },
      { label: 'Products', value: productRows?.length ?? null },
      ...activityReport.metrics,
    ];
    return {
      metrics,
      breakdown: [
        { label: 'Approved companies', value: companyRows?.filter((company) => company.status === 'approved').length ?? null },
        { label: 'Pending companies', value: companyRows?.filter((company) => company.status === 'pending').length ?? null },
        { label: 'Published products', value: productRows?.filter((product) => product.status === 'published').length ?? null },
        { label: 'Suspended products', value: productRows?.filter((product) => product.status === 'suspended').length ?? null },
      ],
      unavailable: metrics.filter(({ value }) => value === null).map(({ label }) => label),
      topProducts: withProductImages(activityReport.topProducts, productRows),
      topProductsTitle: activityReport.topProductsTitle,
      revenueByMonth: activityReport.revenueByMonth,
    };
  }

  async company(companyId: string): Promise<DashboardReport> {
    const [productResult, activity] = await Promise.all([
      this.products.listByCompany(companyId).catch(() => null), this.activityFor(companyId),
    ]);
    return {
      metrics: [
        { label: 'Products', value: productResult?.length ?? null },
        { label: 'Published products', value: productResult?.filter((product) => product.status === 'published').length ?? null },
        ...activity.metrics,
      ],
      breakdown: [
        { label: 'Sale only', value: productResult?.filter((product) => product.offerType === 'sale').length ?? null },
        { label: 'Rental only', value: productResult?.filter((product) => product.offerType === 'rent').length ?? null },
        { label: 'Sale and rental', value: productResult?.filter((product) => product.offerType === 'both').length ?? null },
      ],
      unavailable: activity.unavailable,
      topProducts: withProductImages(activity.topProducts, productResult),
      topProductsTitle: activity.topProductsTitle,
      revenueByMonth: activity.revenueByMonth,
    };
  }

  /** Service-provider overview counts and charts, sourced from that provider's own services and bookings. */
  async serviceProvider(companyId: string): Promise<DashboardReport> {
    const [servicesResult, bookingsResult] = await Promise.allSettled([
      this.services.listByCompany(companyId),
      this.bookings.listByCompany(companyId),
    ]);
    const services = fulfilled(servicesResult);
    const bookings = fulfilled(bookingsResult);
    const metrics: ReportMetric[] = [
      { label: 'Services', value: services?.length ?? null },
      { label: 'Bookings', value: bookings?.length ?? null },
      { label: 'Booking requests', value: bookings?.filter((booking) => booking.status === 'pending').length ?? null },
      { label: 'Confirmed bookings', value: bookings?.filter((booking) => booking.status === 'confirmed').length ?? null },
    ];
    const serviceStatuses: ReportMetric[] = [
      { label: 'Published', value: services?.filter((service) => service.status === 'published').length ?? null },
      { label: 'Suspended', value: services?.filter((service) => service.status === 'suspended').length ?? null },
    ];
    const bookingStatuses: ReportMetric[] = ['pending', 'confirmed', 'completed', 'cancelled', 'rejected'].map((status) => ({
      label: status[0].toUpperCase() + status.slice(1),
      value: bookings?.filter((booking) => booking.status.toLowerCase() === status).length ?? null,
    }));
    return {
      metrics,
      breakdown: [],
      unavailable: metrics.filter(({ value }) => value === null).map(({ label }) => label),
      topProducts: null,
      topProductsTitle: '',
      revenueByMonth: [],
      serviceProviderCharts: [
        { title: 'Bookings', metrics: bookingStatuses, type: 'donut' },
        { title: 'Services', metrics: serviceStatuses, type: 'bars' },
      ],
    };
  }

  /**
   * A Delivery-category provider's own dashboard: shipments and contracts, not products/services/orders (which do
   * not apply to a carrier). Reuses deliveryReport() exactly as the Delivery contracts page already does - no new
   * counting logic. Quoted fees are the carrier's agreed cost, confirmed mock (never real settlement); never shown
   * as earned revenue here.
   */
  async delivery(companyId: string): Promise<DashboardReport> {
    const [shipmentsResult, contractsResult] = await Promise.allSettled([
      this.deliveryApi.listForProvider(companyId), this.deliveryCycle.providerContracts(),
    ]);
    const shipments = shipmentsResult.status === 'fulfilled' ? shipmentsResult.value : null;
    const contracts = contractsResult.status === 'fulfilled' ? contractsResult.value : null;
    const report = shipments ? deliveryReport(shipments.map((s) => ({ recordType: 'shipment', ...(s as unknown as Record<string, unknown>) }))) : null;
    const activeContracts = contracts?.filter((c) => c.status === 'active').length ?? null;
    const metrics: ReportMetric[] = [
      { label: 'Shipments', value: report?.shipments ?? null },
      { label: 'In progress', value: report?.open ?? null },
      { label: 'Delivered', value: report?.delivered ?? null },
      { label: 'Failed', value: report?.failed ?? null },
      { label: 'Active contracts', value: activeContracts },
      { label: 'Quoted carrier fees', value: report?.quotedFees ?? null, currency: 'JOD' },
    ];
    const byStatus = Object.entries(report?.byStatus ?? {}).map(([label, quantity]) => ({ label, quantity })).sort((a, b) => b.quantity - a.quantity);
    return {
      metrics,
      breakdown: [
        { label: 'Delivery legs', value: report?.deliveryLegs ?? null },
        { label: 'Return legs', value: report?.returnLegs ?? null },
      ],
      unavailable: metrics.filter(({ value }) => value === null).map(({ label }) => label),
      topProducts: report ? byStatus : null,
      topProductsTitle: 'Shipments by status',
      revenueByMonth: [],
    };
  }

  private async activityFor(companyId?: string) {
    const [services, orders, rentals, bookings] = await Promise.allSettled([
      this.activity?.serviceCount?.(companyId) ?? (companyId === undefined
        ? this.services.listAll() : this.services.listByCompany(companyId)).then((rows) => rows.length),
      this.activity?.orders?.(companyId) ?? this.transactions.salesReport(companyId),
      this.activity?.rentals?.(companyId) ?? this.transactions.rentalReport(companyId),
      this.activity?.bookingCount?.(companyId) ?? (companyId === undefined
        ? this.bookings.list() : this.bookings.listByCompany(companyId)).then((rows) => rows.length),
    ]);
    return summarizeActivity(fulfilled(services), fulfilled(orders), fulfilled(rentals), fulfilled(bookings));
  }
}

function fulfilled<T>(result: PromiseSettledResult<T>): NonNullable<T> | null {
  return result.status === 'fulfilled' ? result.value ?? null : null;
}

function money(rows: { revenue: number }[]): number {
  return rows.reduce((total, row) => total + Math.round(row.revenue * 1000), 0) / 1000;
}

function summarizeActivity(services: number | null, orders: ReportSale[] | null, rentals: ReportRental[] | null, bookings: number | null) {
  const metrics: ReportMetric[] = [
    { label: 'Services', value: services },
    { label: 'Orders', value: orders?.length ?? null },
    { label: 'Rentals', value: rentals?.length ?? null },
    { label: 'Bookings', value: bookings },
    { label: 'Sales', value: orders ? money(orders) : null, currency: 'JOD' },
    { label: 'Rental revenue', value: rentals ? money(rentals) : null, currency: 'JOD' },
    { label: 'Items currently rented', value: rentals?.reduce((sum, item) => sum + item.currentlyRentedQuantity, 0) ?? null },
  ];

  const topProducts = mostRequestedProducts(orders, rentals);
  const topProductsTitle = orders && rentals ? 'Most requested products'
    : orders ? 'Most requested purchase products' : rentals ? 'Most requested rental products' : 'Most requested products';
  const months = new Set([...(orders ?? []).map((row) => row.month), ...(rentals ?? []).map((row) => row.month)]);
  const revenueByMonth = [...months].filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month)).sort().map((month) => ({
    month,
    sales: orders ? money(orders.filter((order) => order.month === month)) : null,
    rentals: rentals ? money(rentals.filter((rental) => rental.month === month)) : null,
  }));
  return { metrics, topProducts, topProductsTitle, revenueByMonth, unavailable: metrics.filter(({ value }) => value === null).map(({ label }) => label) };
}

function withProductImages(ranking: DashboardReport['topProducts'], products: Product[] | null): DashboardReport['topProducts'] {
  if (!ranking || !products) return ranking;
  const images = new Map(products.map(product => [product.id, product.images?.[0]?.url]));
  return ranking.map(item => ({ ...item, imageUrl: item.productId ? images.get(item.productId) : undefined }));
}

function mostRequestedProducts(orders: ReportSale[] | null, rentals: ReportRental[] | null): DashboardReport['topProducts'] {
  if ((!orders && !rentals) || rentals?.some((rental) => !rental.requestedItems)) return null;
  const items = [...(orders ?? []).flatMap((order) => order.items), ...(rentals ?? []).flatMap((rental) => rental.requestedItems ?? [])];
  const products = new Map<string, { productId: string; label: string; quantity: number }>();
  for (const { productId, name, requestedQuantity } of items) {
    if (requestedQuantity === undefined || !Number.isSafeInteger(requestedQuantity) || requestedQuantity < 0) return null;
    if (requestedQuantity === 0) continue;
    if (!productId) return null;
    const previous = products.get(productId);
    products.set(productId, { productId, label: name, quantity: (previous?.quantity ?? 0) + requestedQuantity });
  }
  return [...products.values()].sort((a, b) => b.quantity - a.quantity || a.label.localeCompare(b.label)).slice(0, 5);
}
