import { Component, inject } from '@angular/core';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';

@Component({
  selector: 'app-admin-reports-analytics',
  standalone: false,
  templateUrl: './admin-reports-analytics.component.html',
  styleUrls: ['./admin-reports-analytics.component.css', '../../admin-page.css'],
})
export class AdminReportsAnalyticsComponent {
  private readonly reports = inject(ReportService);
  report: DashboardReport | null = null;
  asOf = '';
  loading = true;
  error = '';

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      this.report = await this.reports.platform();
      this.asOf = new Date().toISOString();
    } catch {
      this.report = null;
      this.asOf = '';
      this.error = 'The platform report could not be loaded. Try refreshing.';
    } finally {
      this.loading = false;
    }
  }

  downloadCsv(): void {
    if (this.loading || !this.report) return;
    const { metrics, breakdown, revenueByMonth, topProducts, topProductsTitle } = this.report;
    const rows: (string | number)[][] = [['Section', 'Metric', 'Period', 'Value', 'Unit', 'Status', 'Loaded at']];
    const add = (section: string, label: string, period: string, value: number | null, unit = '') =>
      rows.push([section, label, period, value ?? '', unit, value === null ? 'Unavailable' : 'Available', this.asOf]);
    for (const { label, value, currency } of metrics) add('Platform', label, '', value, currency);
    for (const { label, value } of breakdown) add('Breakdown', label, '', value);
    for (const { month, sales, rentals } of revenueByMonth) {
      add('Monthly revenue', 'Sales', month, sales, 'JOD');
      add('Monthly revenue', 'Rentals', month, rentals, 'JOD');
    }
    if (topProducts === null) add('Products', topProductsTitle, '', null, 'Units');
    else for (const { label, quantity } of topProducts) add('Products', label, '', quantity, 'Units');

    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `smartevent-admin-report-${this.asOf.slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value);
  // Product names come from the catalogue and must remain text in spreadsheets.
  const text = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}
