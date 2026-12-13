import { Component, inject } from '@angular/core';
import type { ReportData } from '../../../../members/sara/reports/report-data';
import { translateText } from '../../../../core/i18n/i18n';
import { LanguageService } from '../../../../core/i18n/language.service';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';
import { AdminRecordsReportsService, isRecordsReport, RECORD_REPORTS, recordsReportSettings } from './admin-records-reports.service';
import type { RecordsReportType, ReportDefinition, ResultRow } from './admin-records-reports.service';

type ReportType = 'revenue' | RecordsReportType;

const REVENUE_REPORT: ReportDefinition = {
  title: 'dash.revenueMonth', rowHeading: 'dash.month',
  columns: [{ title: 'dash.sales', unit: 'JOD' }, { title: 'dash.rentals', unit: 'JOD' }],
};

const COPY = {
  en: {
    introduction: 'Choose a report, filter the results, and export the records you need.',
    type: 'Report', open: 'Open report',
    filters: 'Filters', from: 'From month', to: 'To month', search: 'Search records',
    apply: 'Apply filters', matchingRows: 'matching rows', allRecords: 'All records',
    loadError: 'The platform report could not be loaded. Try refreshing.',
  },
  ar: {
    introduction: 'اختاري تقريرًا، صفّي النتائج، ونزّلي السجلات المطلوبة.',
    type: 'التقرير', open: 'فتح التقرير',
    filters: 'الفلاتر', from: 'من شهر', to: 'إلى شهر', search: 'البحث في السجلات',
    apply: 'تطبيق الفلاتر', matchingRows: 'سجلات مطابقة', allRecords: 'كل السجلات',
    loadError: 'تعذّر تحميل تقرير المنصّة. حاولي تحديث الصفحة.',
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
  exportData: ReportData | null = null;
  asOf = '';
  loading = true;
  error = false;
  invalidDates = false;

  get copy() { return COPY[this.language.lang()]; }
  get config(): ReportDefinition {
    return isRecordsReport(this.active) ? recordsReportSettings(this.active) : REVENUE_REPORT;
  }

  get operational(): boolean { return isRecordsReport(this.active); }
  get dated(): boolean { return isRecordsReport(this.active) && !!recordsReportSettings(this.active).dated; }
  get typed(): boolean { return isRecordsReport(this.active) && !!recordsReportSettings(this.active).typed; }
  get hasReport(): boolean { return this.operational ? this.records !== null : this.report !== null; }
  get statuses(): string[] { return this.options('status'); }
  get kinds(): string[] { return this.options('kind'); }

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
    return this.language.t(this.config.title);
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = false;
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
      this.exportData = null;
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
      this.setExportData();
      return;
    }

    if (!this.report) return;
    this.rows = this.report.revenueByMonth
      .filter(({ month }) => inRange(month))
      .sort((a, b) => b.month.localeCompare(a.month))
      .map(({ month, sales, rentals }) => ({ label: month, values: [sales, rentals] }));

    this.setExportData();
  }

  private setExportData(): void {
    const { rowHeading, columns } = this.config;
    const rows = this.rows.map(({ label, values }) => [label, ...values]);
    this.exportData = {
      headers: [rowHeading, ...columns.map(({ title }) => title)],
      rows,
      currencyColumns: [false, ...columns.map(({ unit }) => unit === 'JOD')],
      totalColumns: this.active === 'revenue' ? [false, true, true] : undefined,
      namedValues: !this.operational ? rows.slice(0, 24) : undefined,
      statuses: this.rows.flatMap(({ status }) => status ? [status] : []),
    };
  }

  numeric(value: ResultRow['values'][number]): number | null {
    return typeof value === 'number' ? value : null;
  }
}
