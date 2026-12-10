import { SharedModule } from '../../../shared/shared.module';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import type { OnChanges } from '@angular/core';
import type { DashboardReport } from '../../../core/services/report.service';
import { ReportToolsComponent } from './report-tools.component';
import type { ReportCell, ReportData } from './report-data';
import { SellerActivityReportComponent } from './seller-activity-report.component';

@Component({
  selector: 'app-report-summary',
  standalone: true,
  imports: [CommonModule, SharedModule, ReportToolsComponent, SellerActivityReportComponent],
  templateUrl: './report-summary.component.html',
  styleUrls: ['./report-summary.component.css'],
})
export class ReportSummaryComponent implements OnChanges {
  @Input({ required: true }) report!: DashboardReport;
  @Input() reportTitle = 'ui.financial-reports';
  @Input() showcase = false;
  @Input() dashboardView = false;
  /** Overrides the "top" table's two column headers (default: dash.product / dash.unitsRequested). Every existing
   * caller omits these and sees no change. */
  @Input() topColumnLabel: string | null = null;
  @Input() topValueLabel: string | null = null;
  exportData: ReportData | null = null;

  ngOnChanges(): void {
    if (!this.report || !this.dashboardView) return;
    const { metrics, breakdown, revenueByMonth, topProducts, topProductsTitle } = this.report;
    const row = (section: string, label: string, value: number | null, currency?: 'JOD'): ReportCell[] =>
      [section, label, currency ? '' : value, currency ? value : ''];
    const named = [
      ...metrics.map(({ label, value, currency }) => row('Summary', label, value, currency)),
      ...breakdown.map(({ label, value, currency }) => row('Breakdown', label, value, currency)),
    ];
    const revenue = revenueByMonth.flatMap(({ month, sales, rentals }) => [
      row('Sales', month, sales, 'JOD'), row('Rental revenue', month, rentals, 'JOD'),
    ]);
    const ranked = (topProducts ?? []).map(({ label, quantity }) => row(topProductsTitle, label, quantity));
    this.exportData = {
      headers: ['ui.section', 'dash.metric', 'ui.report-count', 'ui.report-amount-jod'],
      rows: [...named, ...revenue, ...ranked],
      currencyColumns: [false, false, false, true],
      namedValues: [
        ...named,
        ...ranked.slice(0, 4).map((item, index) => [item[0], `Rank ${index + 1}`, item[2], '']),
        ...revenue.slice(-6),
      ],
      mixedMetrics: true,
    };
  }

  get maximum(): number {
    return Math.max(1, ...this.report.breakdown.map(({ value }) => value ?? 0));
  }

}
