import { Injectable, inject } from '@angular/core';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { AdminMarketplaceService } from '../../admin-marketplace.service';
import type { AdminOperationRow } from '../../admin-operations.component';
import { AdminTransactionsService } from '../../admin-transactions.service';

export interface ReportColumn {
  title: string;
  metric: string;
  unit: string;
}

export interface ReportDefinition {
  title: string;
  rowHeading: string;
  csvSection: string;
  columns: readonly ReportColumn[];
}

export interface ResultRow {
  label: string;
  values: (string | number | null)[];
  date?: string;
  status?: string;
  kind?: string;
  aliases?: string[];
}

interface RecordsReport extends ReportDefinition {
  nameAr: string;
  dated?: boolean;
  typed?: boolean;
}

const column = (title: string, metric: string, unit = ''): ReportColumn => ({ title, metric, unit });
const COMPANY = column('ui.company-3', 'Company');
const STATUS = column('ui.status', 'Status');
const TYPE = column('reg.type', 'Type');
const DATE = column('ui.date', 'Date');
const QUANTITY = column('ui.quantity', 'Quantity', 'Units');
const TOTAL = column('ui.total', 'Total', 'JOD');
const PAYMENT = column('ui.payment-status', 'Payment status');

export const RECORD_REPORTS = {
  orders: {
    title: 'Sales orders', nameAr: 'طلبات الشراء', csvSection: 'Sales orders', rowHeading: 'ui.order-number', dated: true,
    columns: [COMPANY, STATUS, DATE, QUANTITY, TOTAL, PAYMENT],
  },
  rentals: {
    title: 'Equipment rentals', nameAr: 'إيجارات المعدات', csvSection: 'Equipment rentals', rowHeading: 'ui.rental-number', dated: true,
    columns: [COMPANY, STATUS, column('ui.start-date', 'Start date'), column('ui.end-date', 'End date'), QUANTITY, TOTAL, PAYMENT],
  },
  listings: {
    title: 'Services and venues', nameAr: 'الخدمات والقاعات', csvSection: 'Services and venues', rowHeading: 'reg.name', typed: true,
    columns: [TYPE, COMPANY, STATUS, column('reg.location', 'Location'), column('ui.price', 'Price', 'JOD'), column('ui.pricing-model', 'Pricing model')],
  },
  bookings: {
    title: 'Bookings', nameAr: 'الحجوزات', csvSection: 'Bookings', rowHeading: 'ui.service-name', dated: true, typed: true,
    columns: [TYPE, COMPANY, STATUS, DATE, column('ui.guests-2', 'Guests'), TOTAL],
  },
  inventory: {
    title: 'Product stock', nameAr: 'مخزون المنتجات', csvSection: 'Product stock', rowHeading: 'dash.product', typed: true,
    columns: [COMPANY, STATUS, column('ui.offer-type', 'Offer type'), column('ui.sale-stock', 'Sale stock', 'Units'), column('ui.rental-stock', 'Rental stock', 'Units')],
  },
  categories: {
    title: 'Categories', nameAr: 'الفئات', csvSection: 'Categories', rowHeading: 'reg.name', typed: true,
    columns: [TYPE, STATUS, column('ui.sort-order', 'Sort order')],
  },
} satisfies Record<string, RecordsReport>;

export type RecordsReportType = keyof typeof RECORD_REPORTS;

export function isRecordsReport(type: string): type is RecordsReportType {
  return Object.hasOwn(RECORD_REPORTS, type);
}

export function recordsReportSettings(type: RecordsReportType): RecordsReport {
  return RECORD_REPORTS[type];
}

const day = (value?: string): string => value?.slice(0, 10) ?? '';

@Injectable({ providedIn: 'root' })
export class AdminRecordsReportsService {
  private readonly transactions = inject(AdminTransactionsService);
  private readonly marketplace = inject(AdminMarketplaceService);
  private readonly products = inject(ProductService);
  private readonly categories = inject(CategoryService);

  async load(type: RecordsReportType): Promise<ResultRow[]> {
    switch (type) {
      case 'orders':
      case 'rentals':
        return (await this.transactions.list(type === 'orders' ? 'order' : 'rental')).map(transactionRow);
      case 'listings':
        return (await this.marketplace.listServices()).map((row) => operationRow(row, [
          row.kind, row.company, row.status, row.location || null, row.total ?? null,
          row.total === undefined ? null : (row.amountLabel ?? null),
        ]));
      case 'bookings':
        return (await this.marketplace.listBookings()).map((row) => operationRow(row, [
          row.kind, row.company, row.status, day(row.date) || null, row.quantity ?? null, row.total ?? null,
        ]));
      case 'inventory':
        return (await this.products.list()).map((p) => ({
          label: p.name, status: p.status, kind: p.offerType, aliases: [p.id, p.nameAr, p.companyId],
          values: [p.companyId, p.status, p.offerType, p.stock.forSale, p.stock.forRent],
        }));
      case 'categories':
        return (await this.categories.list()).sort((a, b) => a.sortOrder - b.sortOrder).map((category) => {
          const status = category.isActive ? 'active' : 'inactive';
          return {
            label: category.name, status, kind: category.kind, aliases: [category.id, category.nameAr],
            values: [category.kind, status, category.sortOrder],
          };
        });
    }
  }
}

function transactionRow(row: AdminOperationRow): ResultRow {
  const dates = row.kind === 'rental' ? [day(row.date) || null, day(row.endDate) || null] : [day(row.date) || null];
  return operationRow(row, [row.company, row.status, ...dates, row.quantity ?? null, row.total ?? null, row.paymentStatus || null]);
}

function operationRow(row: AdminOperationRow, values: ResultRow['values']): ResultRow {
  return {
    label: row.reference ? row.reference + ' · ' + row.label : row.label, values, status: row.status, kind: row.kind, date: day(row.date),
    aliases: [row.id, row.reference ?? '', row.company, row.checkoutId ?? ''],
  };
}
