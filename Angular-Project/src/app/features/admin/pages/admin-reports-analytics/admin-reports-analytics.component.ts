import { Component, inject } from '@angular/core';
import { exportExcel } from './report-excel';
import { exportPdf } from './report-pdf';
import type { AdminReviewSource } from '../../admin-ai-review.component';
import { translateText } from '../../../../core/i18n/i18n';
import { LanguageService } from '../../../../core/i18n/language.service';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';
import { AdminRecordsReportsService, isRecordsReport, RECORD_REPORTS, recordsReportSettings } from './admin-records-reports.service';
import type { RecordsReportType, ReportDefinition, ResultRow } from './admin-records-reports.service';

type SummaryReportType = 'revenue' | 'breakdown' | 'products' | 'accounts';
type ReportType = SummaryReportType | RecordsReportType;

const REPORTS: Record<SummaryReportType, ReportDefinition> = {
  revenue: {
    title: 'dash.revenueMonth', rowHeading: 'dash.month', csvSection: 'Monthly revenue',
    columns: [{ title: 'dash.sales', metric: 'Sales', unit: 'JOD' }, { title: 'dash.rentals', metric: 'Rentals', unit: 'JOD' }],
  },
  breakdown: {
    title: 'dash.breakdown', rowHeading: 'dash.metric', csvSection: 'Breakdown',
    columns: [{ title: 'dash.count', metric: 'Count', unit: '' }],
  },
  accounts: {
    title: '', rowHeading: 'dash.metric', csvSection: 'Users and companies',
    columns: [{ title: 'dash.count', metric: 'Count', unit: '' }],
  },
  products: {
    title: '', rowHeading: 'dash.product', csvSection: 'Products',
    columns: [{ title: 'dash.unitsRequested', metric: 'Units requested', unit: 'Units' }],
  },
};

const COPY = {
  en: {
    introduction: 'Choose a report, filter the results, and export the records you need.',
    choose: 'Choose a report', type: 'Report', open: 'Open report', products: 'Most requested products', accounts: 'Users and companies', summary: 'Summary reports', records: 'Detailed reports',
    filters: 'Filters', from: 'From month', to: 'To month', search: 'Search records',
    apply: 'Apply filters', results: 'Results', matchingRows: 'matching rows', allRecords: 'All records',
    export: 'Export', excel: 'Export Excel', pdf: 'Export PDF', exportError: 'The file could not be created. Try exporting again.', loadError: 'The platform report could not be loaded. Try refreshing.',
  },
  ar: {
    introduction: 'اختاري تقريرًا، صفّي النتائج، ونزّلي السجلات المطلوبة.',
    choose: 'اختيار التقرير', type: 'التقرير', open: 'فتح التقرير', products: 'المنتجات الأكثر طلبًا', accounts: 'المستخدمون والشركات', summary: 'تقارير الملخّص', records: 'التقارير التفصيلية',
    filters: 'الفلاتر', from: 'من شهر', to: 'إلى شهر', search: 'البحث في السجلات',
    apply: 'تطبيق الفلاتر', results: 'النتائج', matchingRows: 'سجلات مطابقة', allRecords: 'كل السجلات',
    export: 'تصدير', excel: 'تصدير Excel', pdf: 'تصدير PDF', exportError: 'تعذّر إنشاء الملف. حاولي التصدير مرة أخرى.', loadError: 'تعذّر تحميل تقرير المنصّة. حاولي تحديث الصفحة.',
  },
};

interface ReportFilters {
  query: string;
  status: string;
  kind: string;
  from: string;
  to: string;
}

const emptyFilters = (): ReportFilters => ({ query: '', status: '', kind: '', from: '', to: '' });

@Component({
  selector: 'app-admin-reports-analytics',
  standalone: false,
  templateUrl: './admin-reports-analytics.component.html',
  styleUrls: ['./admin-reports-analytics.component.css', '../../admin-page.css'],
})
export class AdminReportsAnalyticsComponent {
  private readonly reports = inject(ReportService);
  private readonly recordReports = inject(AdminRecordsReportsService);
  private readonly language = inject(LanguageService);
  private report: DashboardReport | null = null;
  private records: ResultRow[] | null = null;
  readonly recordTypes = Object.keys(RECORD_REPORTS) as RecordsReportType[];
  private applied = emptyFilters();

  selected: ReportType = 'revenue';
  active: ReportType = 'revenue';
  filters = emptyFilters();
  rows: ResultRow[] = [];
  sources: AdminReviewSource[] = [];
  asOf = '';
  loading = true;
  error = false;
  exportError = false;
  invalidDates = false;

  get copy() { return COPY[this.language.lang()]; }
  get config(): ReportDefinition {
    return isRecordsReport(this.active) ? recordsReportSettings(this.active) : REPORTS[this.active];
  }

  get operational(): boolean { return isRecordsReport(this.active); }
  get dated(): boolean { return isRecordsReport(this.active) && !!recordsReportSettings(this.active).dated; }
  get typed(): boolean { return isRecordsReport(this.active) && !!recordsReportSettings(this.active).typed; }
  get hasReport(): boolean { return this.operational ? this.records !== null : this.report !== null; }
  get productsUnavailable() { return this.active === 'products' && this.report?.topProducts === null; }
  get statuses(): string[] { return this.options('status'); }
  get kinds(): string[] { return this.options('kind'); }
  get reviewType(): 'risk' | 'catalog' | 'reports' {
    if (this.dated) return 'risk';
    return this.active === 'listings' ? 'catalog' : 'reports';
  }

  get scope(): string {
    const { query, status, kind, from, to } = this.applied;
    const period = from || to ? `${from || '…'} – ${to || '…'}` : '';
    return [query, status && translateText(this.language.lang(), status), kind && translateText(this.language.lang(), kind), period]
      .filter(Boolean).join(' · ') || this.copy.allRecords;
  }

  recordTitle(type: RecordsReportType): string {
    const report = RECORD_REPORTS[type];
    return this.language.lang() === 'ar' ? report.nameAr : report.title;
  }

  private options(field: 'status' | 'kind'): string[] {
    return [...new Set((this.records ?? []).flatMap((row) => row[field] ? [row[field]] : []))].sort();
  }

  get title(): string {
    if (isRecordsReport(this.active)) return this.recordTitle(this.active);
    if (this.active === 'accounts') return this.copy.accounts;
    return this.active === 'products'
      ? translateText(this.language.lang(), this.report?.topProductsTitle || 'Most requested products')
      : this.language.t(this.config.title);
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = false;
    this.exportError = false;
    try {
      if (isRecordsReport(this.active)) {
        this.records = await this.recordReports.load(this.active);
      } else {
        this.report = await this.reports.platform();
      }
      this.asOf = new Date().toISOString();
      this.updateResults();
    } catch {
      this.report = null;
      this.records = null;
      this.rows = [];
      this.sources = [];
      this.asOf = '';
      this.error = true;
    } finally {
      this.loading = false;
    }
  }

  async openReport(): Promise<void> {
    if (this.loading || this.active === this.selected) return;
    this.active = this.selected;
    this.filters = emptyFilters();
    this.applied = emptyFilters();
    this.invalidDates = false;
    await this.load();
  }

  applyFilters(): void {
    this.exportError = false;
    const { query, status, kind, from, to } = this.filters;
    const datesEnabled = this.active === 'revenue' || this.dated;
    this.invalidDates = datesEnabled && !!from && !!to && from > to;
    if (this.invalidDates) return;
    this.applied = {
      query: this.active === 'revenue' ? '' : query.trim(),
      status: this.operational ? status : '',
      kind: this.typed ? kind : '',
      from: datesEnabled ? from : '',
      to: datesEnabled ? to : '',
    };
    this.updateResults();
  }

  clearFilters(): void {
    this.filters = emptyFilters();
    this.applyFilters();
  }

  private updateResults(): void {
    const { query, status, kind, from, to } = this.applied;
    const search = query.toLowerCase();
    const matches = (label: string): boolean =>
      label.toLowerCase().includes(search) || translateText(this.language.lang(), label).toLowerCase().includes(search);
    const inRange = (date?: string): boolean =>
      (!from && !to) || (!!date && (!from || date >= from) && (!to || date <= to));

    if (isRecordsReport(this.active)) {
      this.rows = (this.records ?? []).filter((row) =>
        (!status || row.status === status) && (!kind || row.kind === kind) &&
        inRange(row.date) && [row.label, ...row.aliases ?? []].some(matches),
      );
      this.sources = this.rows.slice(0, 24).map((row, index) => ({
        ref: `${index + 1}. ${row.label}`,
        facts: {
          kind: row.kind, status: row.status, date: row.date,
          ...Object.fromEntries(this.config.columns.flatMap(({ metric, unit }, column) => {
            const value = row.values[column];
            return typeof value === 'number' ? [[unit === 'JOD' ? `${metric} (JOD)` : metric, value]] : [];
          })),
        },
      }));
      return;
    }

    if (!this.report) return;
    const { metrics, breakdown, revenueByMonth, topProducts } = this.report;
    switch (this.active) {
      case 'revenue':
        this.rows = revenueByMonth
          .filter(({ month }) => inRange(month))
          .map(({ month, sales, rentals }) => ({ label: month, values: [sales, rentals] }));
        break;
      case 'breakdown':
        this.rows = breakdown.filter(({ label }) => matches(label)).map(({ label, value }) => ({ label, values: [value] }));
        break;
      case 'accounts':
        this.rows = [...metrics, ...breakdown]
          .filter(({ label }) => ['Users', 'Customers', 'Companies', 'Approved companies', 'Pending companies'].includes(label) && matches(label))
          .map(({ label, value }) => ({ label, values: [value] }));
        break;
      case 'products':
        this.rows = (topProducts ?? []).filter(({ label }) => matches(label)).map(({ label, quantity }) => ({ label, values: [quantity] }));
        break;
    }

    this.sources = this.rows
      .filter(({ values }) => values.some((value) => value !== null))
      .slice(this.active === 'revenue' ? -12 : 0)
      .map(({ label, values }, index) => ({
        ref: `${index + 1}. ${label}`,
        facts: Object.fromEntries(this.config.columns.map(({ metric, unit }, column) =>
          [unit === 'JOD' ? `${metric} (JOD)` : metric, values[column]])),
      }));
  }

  downloadReport(format: 'xlsx' | 'pdf'): void {
    if (this.loading || !this.rows.length) return;
    this.exportError = false;
    const lang = this.language.lang();
    const { columns, rowHeading } = this.config;
    const headers = [this.language.t(rowHeading), ...columns.map(({ title }) => this.language.t(title))];
    const unavailable = translateText(lang, 'Unavailable');
    const table = this.rows.map(({ label, values }) => [translateText(lang, label),
      ...values.map((value) => typeof value === 'number' ? value : value === null ? unavailable : translateText(lang, value))]);
    const rtl = this.language.dir() === 'rtl';

    try {
      if (format === 'xlsx') {
        this.download(exportExcel([headers, ...table], rtl, [false, ...columns.map(({ unit }) => unit === 'JOD')]), format);
        return;
      }

      const locale = this.language.locale();
      const decimal = new Intl.NumberFormat(locale);
      const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'JOD' });
      const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
      const rows = table.map((row) => row.map((cell, index) => typeof cell === 'number'
        ? (columns[index - 1].unit === 'JOD' ? money : decimal).format(cell) : cell));
      this.download(exportPdf({
        title: this.title, scope: this.scope, loadedAt: date.format(new Date(this.asOf)), headers, rows, rtl,
      }), format);
    } catch {
      this.exportError = true;
    }
  }

  downloadCsv(): void {
    if (this.loading || !this.rows.length) return;
    const { columns, csvSection, rowHeading } = this.config;
    if (this.operational) {
      const headers = [this.language.t(rowHeading), ...columns.map(({ title, unit }) =>
        this.language.t(title) + (unit === 'JOD' ? ' (JOD)' : ''))];
      const detail = this.rows.map(({ label, values }) => [label, ...values.map((value) => value ?? 'Unavailable')]);
      this.downloadCsvRows([headers, ...detail]);
      return;
    }
    const rows: (string | number)[][] = [['Section', 'Metric', 'Period', 'Value', 'Unit', 'Status', 'Loaded at']];
    for (const { label, values } of this.rows) {
      columns.forEach(({ metric, unit }, index) => {
        const value = values[index];
        rows.push([
          csvSection, this.active === 'revenue' ? metric : label, this.active === 'revenue' ? label : '',
          value ?? '', unit, value === null ? 'Unavailable' : 'Available', this.asOf,
        ]);
      });
    }
    this.downloadCsvRows(rows);
  }

  private downloadCsvRows(rows: readonly (readonly (number | string)[])[]): void {
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    this.download(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), 'csv');
  }

  numeric(value: ResultRow['values'][number]): number | null {
    return typeof value === 'number' ? value : null;
  }

  private download(file: Blob, extension: 'csv' | 'xlsx' | 'pdf'): void {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smartevent-${this.active}-${this.asOf.slice(0, 10)}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value);
  // Catalogue labels must remain text in spreadsheets.
  const text = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}
