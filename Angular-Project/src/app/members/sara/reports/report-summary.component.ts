import { SharedModule } from '../../../shared/shared.module';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import type { OnChanges } from '@angular/core';
import type { DashboardReport, ReportMetric } from '../../../core/services/report.service';
import { ReportToolsComponent } from './report-tools.component';
import type { ReportCell, ReportData } from './report-data';
import { SellerActivityReportComponent } from './seller-activity-report.component';
import { SafeImageComponent } from '../../../shared/components/safe-image/safe-image.component';
import { DashboardIconComponent } from './dashboard-icon.component';

const BREAKDOWN_COLORS = ['var(--primary)', 'var(--gold)', 'var(--warning)', 'var(--warning-bg)'];
const CHART_WIDTH = 600;
const CHART_HEIGHT = 144;
const CHART_INSET = 7;

@Component({
  selector: 'app-report-summary',
  standalone: true,
  imports: [CommonModule, SharedModule, ReportToolsComponent, SellerActivityReportComponent, SafeImageComponent, DashboardIconComponent],
  templateUrl: './report-summary.component.html',
  styleUrls: ['./report-summary.component.css', './dashboard-panels.css'],
})
export class ReportSummaryComponent implements OnChanges {
  @Input({ required: true }) report!: DashboardReport;
  @Input() reportTitle = 'ui.financial-reports';
  @Input() showcase = false;
  @Input() dashboardView = false;
  @Input() breakdownTitle = '';
  @Input() groupAnalysisSections = false;
  /** The service-provider overview only shows service and booking metrics. */
  @Input() serviceProviderDashboard = false;
  /** Overrides the "top" table's two column headers (default: dash.product / dash.unitsRequested). Every existing
   * caller omits these and sees no change. */
  @Input() topColumnLabel: string | null = null;
  @Input() topValueLabel: string | null = null;
  exportData: ReportData | null = null;
  revenueMonths: string[] = [];
  revenueAxis: number[] = [];
  revenueSeries: { key: string; path: string; points: { x: number; y: number }[] }[] = [];
  breakdownColors = BREAKDOWN_COLORS;
  breakdownFill = '';
  breakdownTotal: number | null = null;
  providerCharts: { title: string; type: 'donut' | 'bars'; metrics: (ReportMetric & { color: string; width: number })[]; total: number | null; fill: string }[] = [];

  ngOnChanges(): void {
    if (!this.report || !this.dashboardView) return;
    const { metrics, breakdown, revenueByMonth, topProducts, topProductsTitle } = this.report;
    this.prepareCharts();
    this.prepareProviderCharts();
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

  private prepareProviderCharts(): void {
    const colors = ['var(--primary)', 'var(--gold)', 'var(--warning)', 'var(--success)', 'var(--danger)'];
    this.providerCharts = (this.report.serviceProviderCharts ?? []).map((chart) => {
      const values = chart.metrics.map((metric) => metric.value);
      const total = values.includes(null) ? null : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      const max = Math.max(1, ...values.map((value) => value ?? 0));
      let end = 0;
      const slices = chart.metrics.flatMap((metric, index) => {
        if (!metric.value || !total) return [];
        const start = end;
        end += metric.value / total * 100;
        return [`${colors[index % colors.length]} ${start}% ${end}%`];
      });
      return {
        title: chart.title,
        type: chart.type,
        total,
        fill: slices.length ? `conic-gradient(${slices.join(', ')})` : '',
        metrics: chart.metrics.map((metric, index) => ({
          ...metric,
          color: colors[index % colors.length],
          width: metric.value === null ? 0 : metric.value / max * 100,
        })),
      };
    });
  }

  private prepareCharts(): void {
    const months = this.report.revenueByMonth.slice(-12);
    const amounts = months.flatMap(({ sales, rentals }) => [sales ?? 0, rentals ?? 0]);
    const top = Math.max(1, ...amounts);
    const bottom = Math.min(0, ...amounts);
    const span = top - bottom;
    this.revenueMonths = months.map(({ month }) => month);
    this.revenueAxis = [top, bottom + span / 2, bottom];
    this.revenueSeries = (['sales', 'rentals'] as const).map(key => {
      const points: { x: number; y: number }[] = [];
      const commands: string[] = [];
      let started = false;
      months.forEach((month, i) => {
        const amount = month[key];
        if (amount === null) { started = false; return; }
        const x = (i + .5) / months.length * CHART_WIDTH;
        const y = CHART_INSET + (top - amount) / span * (CHART_HEIGHT - CHART_INSET * 2);
        points.push({ x, y });
        commands.push(`${started ? 'L' : 'M'} ${x} ${y}`);
        started = true;
      });
      return { key, path: commands.join(' '), points };
    });

    const counts = this.report.breakdown.map(({ value }) => value);
    const total = counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    this.breakdownTotal = counts.includes(null) ? null : total;
    let end = 0;
    const segments = counts.flatMap((value, i) => {
      if (!value || !total) return [];
      const start = end;
      end += value / total * 100;
      return [`${BREAKDOWN_COLORS[i % BREAKDOWN_COLORS.length]} ${start}% ${end}%`];
    });
    this.breakdownFill = segments.length ? `conic-gradient(${segments.join(', ')})` : '';
  }

}
