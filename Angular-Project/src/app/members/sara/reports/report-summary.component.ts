import { SharedModule } from '../../../shared/shared.module';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import type { DashboardReport } from '../../../core/services/report.service';

@Component({
  selector: 'app-report-summary',
  standalone: true,
  imports: [CommonModule, SharedModule],
  templateUrl: './report-summary.component.html',
  styleUrls: ['./report-summary.component.css'],
})
export class ReportSummaryComponent {
  @Input({ required: true }) report!: DashboardReport;
  @Input() showcase = false;
  /** Overrides the "top" table's two column headers (default: dash.product / dash.unitsRequested). Every existing
   * caller omits these and sees no change. */
  @Input() topColumnLabel: string | null = null;
  @Input() topValueLabel: string | null = null;

  get maximum(): number {
    return Math.max(1, ...this.report.breakdown.map(({ value }) => value ?? 0));
  }
}
