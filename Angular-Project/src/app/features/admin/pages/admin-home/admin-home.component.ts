import { Component, inject } from '@angular/core';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';

@Component({
  selector: 'app-admin-home',
  standalone: false,
  templateUrl: './admin-home.component.html',
  styleUrls: ['./admin-home.component.css', '../../admin-page.css'],
})
export class AdminHomeComponent {
  private readonly reports = inject(ReportService);
  report: DashboardReport | null = null;
  asOf = '';
  loading = true;
  error = '';

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.error = '';
      this.report = await this.reports.platform();
      this.asOf = new Date().toISOString();
    } catch {
      this.error = 'The records could not be loaded. Try again later.';
    } finally {
      this.loading = false;
    }
  }
}
