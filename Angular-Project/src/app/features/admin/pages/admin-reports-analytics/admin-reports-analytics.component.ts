import { Component, inject } from '@angular/core';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';

@Component({
  selector: 'app-admin-reports-analytics',
  standalone: false,
  templateUrl: './admin-reports-analytics.component.html',
  styleUrls: ['./admin-reports-analytics.component.css'],
})
export class AdminReportsAnalyticsComponent {
  private readonly reports = inject(ReportService);
  report: DashboardReport | null = null;
  asOf = '';
  loading = true;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.report = await this.reports.platform();
      this.asOf = new Date().toISOString();
    } finally {
      this.loading = false;
    }
  }
}
