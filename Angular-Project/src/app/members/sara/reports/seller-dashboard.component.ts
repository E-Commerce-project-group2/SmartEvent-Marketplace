import { Component, Input, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyService } from '../../../core/data/company.service';
import { ReportService } from '../../../core/services/report.service';
import type { DashboardReport } from '../../../core/services/report.service';
import { SharedModule } from '../../../shared/shared.module';
import { ReportSummaryComponent } from './report-summary.component';

@Component({
  selector: 'app-seller-dashboard',
  standalone: true,
  imports: [SharedModule, ReportSummaryComponent],
  templateUrl: './seller-dashboard.component.html',
  styleUrls: ['./seller-dashboard.component.css'],
})
export class SellerDashboardComponent {
  @Input({ required: true }) title!: string;
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly reports = inject(ReportService);
  report: DashboardReport | null = null;
  loading = true;
  error = '';

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    const user = this.auth.user();
    this.loading = true;
    this.error = '';
    try {
      if (!user) {
        this.report = null;
        this.error = 'Sign in to load your dashboard.';
        return;
      }
      const companyId = user.companyId ?? (await this.companies.findByOwner(user.id))?.id;
      if (!companyId) {
        this.report = null;
        this.error = 'Your account has no linked company.';
        return;
      }
      const report = await this.reports.company(companyId);
      if (this.auth.user()?.id === user.id) this.report = report;
    } catch {
      this.error = 'Could not load dashboard figures. Try again.';
    } finally {
      this.loading = false;
    }
  }
}
