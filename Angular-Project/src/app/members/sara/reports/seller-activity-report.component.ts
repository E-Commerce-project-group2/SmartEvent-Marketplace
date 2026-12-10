import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../core/auth/authorization.models';
import { CompanyService } from '../../../core/data/company.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { translateText } from '../../../core/i18n/i18n';
import { DeliveryCycleService } from '../../../core/integration/delivery-cycle.service';
import { DeliveryTripsService } from '../../../core/integration/delivery-trips.service';
import { providerFinance } from '../../../core/integration/provider-finance';
import { SupplierRfqService } from '../../../core/integration/supplier-rfq.service';
import { BookingService } from '../../../core/services/booking.service';
import { CategoryService } from '../../../core/services/category.service';
import type { BookingRecord } from '../../../core/models/booking.model';
import { ProductService } from '../../../core/services/product.service';
import type { DashboardReport } from '../../../core/services/report.service';
import { ServiceCatalogService } from '../../../core/services/service-catalog.service';
import { OrderShipmentService } from '../../../features/customer/cart/order-shipment.service';
import { OrderService } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { DeliveryApiService } from '../../dana/delivery/delivery-api.service';
import { SharedModule } from '../../../shared/shared.module';
import type { ReportCell, ReportData } from './report-data';
import { ReportToolsComponent } from './report-tools.component';

const STATUS = 'ui.status';
const DATE = 'ui.date';
const TYPE = 'reg.type';
const TOTAL = 'ui.total';
const QUANTITY = 'ui.quantity';
const PAYMENT = 'ui.payment-status';
const DELIVERY = 'ui.delivery-method';
const COPY = {
  en: {
    report: 'Report type', apply: 'Apply filters', fromMonth: 'From month', toMonth: 'To month',
    bookingValues: 'Amounts are based on the prices recorded on bookings.',
    companyUnavailable: 'Your provider company could not be loaded.',
    companyUnlinked: 'This account has no linked, approved provider company.',
    reportUnavailable: 'Could not load the selected report.',
    categoryUnavailable: 'The provider category could not be confirmed. General reports are available below.',
  },
  ar: {
    report: 'نوع التقرير', apply: 'تطبيق الفلاتر', fromMonth: 'من شهر', toMonth: 'إلى شهر',
    bookingValues: 'المبالغ مبنية على الأسعار المسجّلة في الحجوزات.',
    companyUnavailable: 'تعذّر تحميل بيانات شركة مزوّد الخدمة.',
    companyUnlinked: 'هذا الحساب غير مرتبط بشركة مزوّد خدمة معتمدة.',
    reportUnavailable: 'تعذّر تحميل التقرير المختار.',
    categoryUnavailable: 'تعذّر التحقق من تصنيف المزوّد. التقارير العامة متاحة أدناه.',
  },
};
const AR_HEADERS: Record<string, string> = {
  'Previous quantity': 'الكمية السابقة', 'New quantity': 'الكمية الجديدة', Version: 'الإصدار',
  Contract: 'العقد', 'Fee per leg': 'الرسوم لكل مرحلة', Reference: 'المرجع',
  Shipment: 'الشحنة', 'Delivery leg': 'مرحلة التوصيل', 'Delivered on': 'تاريخ التسليم',
};

interface ReportDefinition {
  title: string;
  ar: string;
  headers: readonly string[];
  amounts?: readonly number[];
  totals?: readonly boolean[];
}

const COMPANY_REPORTS = {
  revenue: { title: 'Revenue by month', ar: 'الإيرادات حسب الشهر', headers: ['dash.month', 'dash.sales', 'dash.rentals'],
    amounts: [1, 2], totals: [false, true, true] },
  orders: { title: 'Sales orders', ar: 'طلبات الشراء', headers: ['ui.order-number', DATE, STATUS, QUANTITY, TOTAL, PAYMENT, DELIVERY], amounts: [4] },
  rentals: { title: 'Equipment rentals', ar: 'إيجارات المعدات', headers: ['ui.rental-number', 'dash.product', 'ui.start-date', 'ui.end-date', STATUS, QUANTITY, TOTAL, PAYMENT, DELIVERY], amounts: [6] },
  products: { title: 'Products and stock', ar: 'المنتجات والمخزون', headers: ['dash.product', DATE, STATUS, 'ui.offer-type', 'ui.sale-stock', 'ui.rental-stock'] },
  stock: { title: 'Stock movements', ar: 'حركات المخزون', headers: ['dash.product', DATE, TYPE, 'Previous quantity', 'New quantity', 'ui.source'] },
  bookings: { title: 'Bookings', ar: 'الحجوزات', headers: ['ui.booking-id', 'ui.service-name', DATE, STATUS, 'ui.guests-2', TOTAL, PAYMENT], amounts: [5] },
  services: { title: 'Services and venues', ar: 'الخدمات والقاعات', headers: ['reg.name', DATE, TYPE, STATUS, 'ui.pricing-model', 'ui.price'], amounts: [5] },
  quotes: { title: 'Quote requests', ar: 'طلبات عروض الأسعار', headers: ['ui.quote-requests', DATE, STATUS, 'Version', TOTAL], amounts: [4] },
  contracts: { title: 'Delivery contracts', ar: 'عقود التوصيل', headers: ['Contract', DATE, STATUS, 'ui.providers-2', 'Fee per leg'], amounts: [4] },
  shipments: { title: 'Shipments', ar: 'الشحنات', headers: ['Shipment', 'Reference', 'Delivery leg', STATUS, 'Delivered on'] },
  refunds: { title: 'Refunds', ar: 'الاستردادات', headers: ['Reference', DATE, TYPE, 'ui.refund-amount'], amounts: [3] },
} satisfies Record<string, ReportDefinition>;

const REPORTS = {
  ...COMPANY_REPORTS,
  bookingValues: { title: 'Monthly booking values', ar: 'قيم الحجوزات حسب الشهر',
    headers: ['ui.pf-month', 'ui.pf-count', 'ui.pf-confirmed', 'ui.pf-completed', 'ui.pf-pending', 'ui.pf-cancelled', 'ui.pf-rejected'],
    amounts: [2, 3, 4], totals: [false, true, true, true, true, true, true] },
  carrierContracts: { ...COMPANY_REPORTS.contracts, headers: ['Contract', DATE, STATUS, 'ui.suppliers', 'Fee per leg'] },
  carrierShipments: { ...COMPANY_REPORTS.shipments,
    headers: ['Shipment', 'Reference', 'Delivery leg', STATUS, 'ui.trip-pickup', 'Delivered on'] },
  fleet: { title: 'Fleet', ar: 'الأسطول', headers: ['ui.trip-plate', 'ui.trip-type', 'ui.trip-model', STATUS, 'ui.trip-payload', 'ui.trip-volume'] },
  settlement: { title: 'Delivery settlements (mock)', ar: 'تسويات التوصيل (تجريبية)',
    headers: ['Shipment', 'Contract', STATUS, 'ui.trip-payer', 'ui.trip-fee'], amounts: [4] },
} satisfies Record<string, ReportDefinition>;

type ReportType = keyof typeof REPORTS;
type RecordType = Exclude<ReportType, 'revenue'>;
const SUPPLIER_REPORTS: ReportType[] = ['bookingValues', 'bookings', 'services', 'quotes', 'contracts', 'shipments'];
const CARRIER_REPORTS: ReportType[] = ['carrierShipments', 'carrierContracts', 'fleet', 'settlement', 'quotes'];
const GENERAL_PROVIDER_REPORTS: ReportType[] = ['bookingValues', 'bookings', 'services', 'quotes'];

interface ReportRow {
  values: ReportCell[];
  date: string;
  status?: string;
}

const day = (value?: string | null): string => value?.slice(0, 10) ?? '';
const money = (amount?: number, currency?: string): number | null =>
  currency === 'JOD' && typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
const row = (values: ReportCell[], date: string, status?: string): ReportRow => ({ values, date, status });

@Component({
  selector: 'app-seller-activity-report',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedModule, ReportToolsComponent],
  templateUrl: './seller-activity-report.component.html',
  styleUrl: './seller-activity-report.component.css',
})
export class SellerActivityReportComponent {
  @Input() report?: DashboardReport;
  @Input() provider = false;

  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);
  private readonly language = inject(LanguageService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly products = inject(ProductService);
  private readonly bookings = inject(BookingService);
  private readonly services = inject(ServiceCatalogService);
  private readonly rfqs = inject(SupplierRfqService);
  private readonly delivery = inject(DeliveryCycleService);
  private readonly shipments = inject(OrderShipmentService);
  private readonly carrier = inject(DeliveryApiService);
  private readonly trips = inject(DeliveryTripsService);

  types: ReportType[] = Object.keys(COMPANY_REPORTS) as ReportType[];
  type: ReportType = 'revenue';
  from = '';
  to = '';
  query = '';
  status = '';
  scope = '';
  loading = false;
  error: 'companyUnavailable' | 'companyUnlinked' | 'reportUnavailable' | null = null;
  categoryUnconfirmed = false;
  invalidDates = false;
  data: ReportData | null = null;
  private source: ReportRow[] = [];
  private reportOwner = '';
  private providerCompanyId = '';

  get definition(): ReportDefinition { return REPORTS[this.type]; }
  get revenue(): boolean { return this.type === 'revenue'; }
  get byMonth(): boolean { return this.revenue || this.type === 'bookingValues'; }
  get hasDates(): boolean { return this.type !== 'fleet' && this.type !== 'settlement'; }
  get currentSession(): boolean {
    return Boolean(this.reportOwner) && this.reportOwner === this.session();
  }
  get copy() { return COPY[this.language.lang()]; }
  get statuses(): string[] { return [...new Set(this.source.flatMap(({ status }) => status || []))].sort(); }
  get unavailableRevenue(): string[] {
    return this.report?.metrics.filter(({ currency, value }) => currency && value === null).map(({ label }) => label) ?? [];
  }

  name(type: ReportType): string {
    return this.language.lang() === 'ar' ? REPORTS[type].ar : REPORTS[type].title;
  }

  headerLabel(key: string): string {
    return (this.language.lang() === 'ar' ? AR_HEADERS[key] : undefined) ?? this.language.t(key);
  }

  ngOnChanges(): void {
    this.reportOwner = this.session();
    if (!this.provider && this.revenue) this.showRevenue();
  }

  ngOnInit(): void {
    this.reportOwner = this.session();
    if (this.provider) {
      this.types = [];
      void this.loadProvider();
    }
  }

  retry(): void {
    if (this.provider && !this.types.length) void this.loadProvider();
    else void this.choose(this.type);
  }

  private async loadProvider(): Promise<void> {
    this.error = null;
    this.loading = true;
    try {
      const user = this.auth.user();
      if (!user || !this.auth.hasRole(['service_provider'])) return;
      const company = await this.companies.getForUser(user);
      if (!this.currentSession) return;
      if (!company || company.status !== 'approved') {
        this.error = 'companyUnlinked';
        return;
      }
      this.providerCompanyId = company.id;
      const categoryId = company.serviceCategoryId ?? user.serviceCategoryId;
      const categories = categoryId ? await this.categories.listProviderCategories().catch(() => []) : [];
      if (!this.currentSession) return;
      const category = categories.find(({ id }) => String(id) === String(categoryId));
      this.categoryUnconfirmed = !category;
      this.types = !category ? GENERAL_PROVIDER_REPORTS
        : category.slug === DELIVERY_CATEGORY_SLUG ? CARRIER_REPORTS : SUPPLIER_REPORTS;
    } catch {
      this.error = 'companyUnavailable';
    } finally {
      this.loading = false;
    }
    if (this.types.length) await this.choose(this.types[0]);
  }

  async choose(type: ReportType): Promise<void> {
    if (this.loading || !this.currentSession || !this.types.includes(type)) return;
    this.type = type;
    this.from = this.to = this.query = this.status = '';
    this.invalidDates = false;
    this.error = null;
    this.data = null;
    this.source = [];
    if (type === 'revenue') {
      this.showRevenue();
      return;
    }
    const user = this.auth.user();
    this.loading = true;
    try {
      if (!user) throw new Error('Company access required.');
      const companyId = this.provider ? this.providerCompanyId : user.companyId ?? (await this.companies.findByOwner(user.id))?.id;
      if (!companyId) throw new Error('Company profile unavailable.');
      const rows = await this.loadRecords(type, companyId);
      const current = this.auth.user();
      if (current?.id !== user.id || current.companyId !== user.companyId || current.role !== user.role || current.status !== 'active') return;
      this.source = rows.sort((a, b) => b.date.localeCompare(a.date));
      this.apply();
    } catch {
      this.error = 'reportUnavailable';
    } finally {
      this.loading = false;
    }
  }

  apply(): void {
    if (!this.currentSession) return;
    this.invalidDates = !!this.from && !!this.to && this.from > this.to;
    if (this.invalidDates) return;
    const search = this.query.trim().toLowerCase();
    const lang = this.language.lang();
    const matches = (value: ReportCell) => value != null &&
      (String(value).toLowerCase().includes(search) || translateText(lang, String(value)).toLowerCase().includes(search));
    const filtered = this.source.filter(({ values, date, status }) => (
      (!this.from || (date && date >= this.from)) && (!this.to || (date && date <= this.to)) &&
      (!this.status || status === this.status) && (!search || values.some(matches))
    ));
    const rows = filtered.map(({ values }) => values);
    this.scope = [[this.from, this.to].filter(Boolean).join(' – '), translateText(lang, this.status), this.query.trim()]
      .filter(Boolean).join(' · ');
    this.data = {
      headers: this.definition.headers, rows,
      currencyColumns: this.definition.headers.map((_, i) => this.definition.amounts?.includes(i) ?? false),
      totalColumns: this.definition.totals,
      namedValues: this.byMonth ? rows.slice(-24) : undefined,
      statuses: filtered.flatMap(({ status }) => status || []),
      arabicHeaders: AR_HEADERS,
    };
  }

  clear(): void {
    this.from = this.to = this.query = this.status = '';
    this.apply();
  }

  numeric(cell: ReportCell): number | null {
    return typeof cell === 'number' ? cell : null;
  }

  private showRevenue(): void {
    this.source = (this.report?.revenueByMonth ?? []).map(({ month, sales, rentals }) => row([month, sales, rentals], month));
    this.apply();
  }

  private session(): string {
    const user = this.auth.user();
    return user?.role === (this.provider ? 'service_provider' : 'company') && user.status === 'active'
      ? JSON.stringify([user.id, user.role, user.companyId]) : '';
  }

  private async loadRecords(type: RecordType, companyId: string): Promise<ReportRow[]> {
    switch (type) {
      case 'orders':
        return (await this.orders.getByCompany(companyId)).map((o) => {
          const date = day(o.createdAt);
          return row([o.orderNumber || o.id, date || null, o.status, o.items?.reduce((sum, item) => sum + item.quantity, 0) ?? null,
            money(o.pricing?.total, o.pricing?.currency), o.payment?.status ?? null, o.delivery?.method ?? null], date, o.status);
        });
      case 'rentals':
        return (await this.rentals.getByCompany(companyId)).map((r) => {
          const date = day(r.period?.startDate);
          return row([r.rentalNumber || r.id, r.productSnapshot?.name ?? null, date || null, day(r.period?.endDate) || null,
            r.status, r.quantity, money(r.pricing?.total, r.pricing?.currency), r.payment?.status ?? null, r.delivery?.method ?? null], date, r.status);
        });
      case 'products':
        return (await this.products.listByCompany(companyId)).map((p) => {
          const date = day(p.createdAt);
          return row([p.name, date || null, p.status, p.offerType, p.stock?.forSale ?? null, p.stock?.forRent ?? null], date, p.status);
        });
      case 'stock':
        return (await this.products.listByCompany(companyId)).flatMap((p) => (p.stockAdjustments ?? []).map((change) => {
          const date = day(change.at);
          return row([p.name, date || null, change.pool, change.from, change.to, change.source], date);
        }));
      case 'bookings':
        return (await this.bookings.listByCompany(companyId)).map((b) => {
          const date = day(b.schedule?.date || b.createdAt);
          return row([b.bookingNumber || b.id, b.serviceSnapshot?.name ?? null, date || null, b.status, b.guests,
            money(b.pricing?.total, b.pricing?.currency), b.payment?.status ?? null], date, b.status);
        });
      case 'bookingValues': {
        const bookings = await this.bookings.listByCompany(companyId);
        const months = new Map<string, BookingRecord[]>();
        for (const booking of bookings) {
          const date = day(booking.schedule?.date || booking.createdAt);
          const month = date.slice(0, 7);
          const group = months.get(month) ?? [];
          group.push(booking);
          months.set(month, group);
        }
        return [...months].map(([month, group]) => {
          const totals = providerFinance(group);
          return row([month || null, totals.bookings, totals.confirmedValue, totals.completedValue, totals.pendingValue,
            totals.cancelledCount, totals.rejectedCount], month);
        });
      }
      case 'services':
        return (await this.services.listByCompany(companyId)).map((s) => {
          const date = day(s.createdAt);
          return row([s.name, date || null, s.serviceType, s.status, s.pricing?.model ?? null,
            money(s.pricing?.amount, s.pricing?.currency)], date, s.status);
        });
      case 'quotes': {
        const { requests } = await this.rfqs.forMyCompany();
        return requests.flatMap((request) => {
          const quotes = request.quotes.filter((item) => String(item.companyId) === companyId);
          if (!quotes.length) {
            const date = day(request.createdAt);
            return [row([request.id, date || null, request.status, null, null], date, request.status)];
          }
          return quotes.map((quote) => {
            const date = day(quote.createdAt || request.createdAt);
            return row([request.id, date || null, request.status, quote.version,
              money(quote.items.reduce((sum, item) => sum + item.subtotal, 0), quote.currency)], date, request.status);
          });
        });
      }
      case 'contracts':
      case 'carrierContracts':
        return (await (type === 'carrierContracts' ? this.delivery.providerContracts() : this.delivery.contracts())).map((contract) => {
          const date = day(contract.createdAt);
          const partner = type === 'carrierContracts' ? contract.supplierCompanyId : contract.deliveryProviderCompanyId;
          return row([contract.id, date || null, contract.status, partner, contract.feePerLeg], date, contract.status);
        });
      case 'shipments':
        return this.shipmentRows(companyId);
      case 'carrierShipments':
        return (await this.carrier.listForProvider(companyId)).map((shipment) => {
          const pickup = day(shipment.scheduledPickupAt);
          const delivered = day(shipment.deliveredAt);
          const date = pickup || day(shipment.createdAt) || delivered;
          const reference = shipment.sourceType === 'booking' ? shipment.bookingId
            : shipment.sourceType === 'rental' ? shipment.rentalId : shipment.orderId ?? shipment.rentalId ?? shipment.bookingId;
          return row([shipment.shipmentNumber || shipment.id, reference == null ? null : String(reference),
            shipment.legType, shipment.status, pickup || null, delivered || null], date, shipment.status);
        });
      case 'fleet':
        return (await this.trips.fleet()).map((vehicle) => {
          const status = vehicle.active ? 'active' : 'inactive';
          return row([vehicle.plateNumber, vehicle.type, vehicle.model, status, vehicle.payloadKg, vehicle.volumeM3], '', status);
        });
      case 'settlement':
        return (await this.trips.myStatement()).lines.map((line) =>
          row([line.shipmentNumber, line.contractId || null, line.status, line.payer || null, line.fee], '', line.status));
      case 'refunds': {
        const [orders, rentals] = await Promise.all([this.orders.getByCompany(companyId), this.rentals.getByCompany(companyId)]);
        const records = [...orders.map((o) => ({ record: o, label: o.orderNumber || o.id, kind: 'Order' })),
          ...rentals.map((r) => ({ record: r, label: r.rentalNumber || r.id, kind: 'Rental' }))];
        return records.flatMap(({ record, label, kind }) => (record.payment?.refunds ?? []).map((refund) => {
          const date = day(refund.at);
          return row([label, date || null, kind, money(refund.amount, record.payment?.currency)], date);
        }));
      }
    }
  }

  private async shipmentRows(companyId: string): Promise<ReportRow[]> {
    if (this.provider) {
      const bookings = await this.bookings.listByCompany(companyId);
      return this.linkedShipments(bookings.map((booking) =>
        ({ type: 'booking', id: booking.id, label: booking.bookingNumber || booking.id })), companyId);
    }
    const [orders, rentals] = await Promise.all([this.orders.getByCompany(companyId), this.rentals.getByCompany(companyId)]);
    const sources = [
      ...orders.map((o) => ({ type: 'order' as const, id: o.id, label: o.orderNumber || o.id })),
      ...rentals.map((r) => ({ type: 'rental' as const, id: r.id, label: r.rentalNumber || r.id })),
    ];
    return this.linkedShipments(sources, companyId);
  }

  private async linkedShipments(sources: { type: 'order' | 'rental' | 'booking'; id: string; label: string }[], companyId: string): Promise<ReportRow[]> {
    const rows: ReportRow[] = [];
    for (let offset = 0; offset < sources.length; offset += 6) {
      const batch = await Promise.all(sources.slice(offset, offset + 6).map(async ({ type, id, label }) =>
        (await this.shipments.getLinked(type, String(id), companyId)).map((shipment) => {
          const date = day(shipment.deliveredAt);
          return row([shipment.shipmentNumber || shipment.id, label, shipment.legType, shipment.status, date || null], date, shipment.status);
        })));
      rows.push(...batch.flat());
    }
    return rows;
  }
}
