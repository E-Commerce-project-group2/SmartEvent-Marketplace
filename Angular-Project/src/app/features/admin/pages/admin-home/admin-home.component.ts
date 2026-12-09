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
  loading = true;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.report = await this.reports.platform();
    } finally {
      this.loading = false;
    }
  }
}
