import { Component, OnInit } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { REPORT_ACTIVITY, ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';
import { ReportSummaryComponent } from '../../../../members/sara/reports/report-summary.component';
import { OrderService } from '../../../customer/cart/order.service';

@Component({
  selector: 'app-company-financial-reports',
  standalone: false,
  templateUrl: './company-financial-reports.component.html',
  providers: [
    ReportService,
    {
      provide: REPORT_ACTIVITY,
      deps: [OrderService],
      useFactory: (orders: OrderService) => ({
        orders: (companyId?: string) => companyId ? orders.companySalesReport(companyId) : Promise.resolve([]),
      }),
    },
  ],
})
export class CompanyFinancialReportsComponent implements OnInit {
  readonly summaryComponent = ReportSummaryComponent;
  report: DashboardReport | null = null;
  loading = false;
  errorMessage = '';

  constructor(
    private auth: AuthService,
    private companies: CompanyService,
    private reports: ReportService,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    if (this.loading) return;
    const user = this.auth.user();
    if (!user) return;

    this.loading = true;
    this.errorMessage = '';
    this.report = null;

    try {
      const companyId = user.companyId ?? (await this.companies.findByOwner(user.id))?.id;
      if (!companyId) {
        this.errorMessage = 'Your account has no linked company.';
        return;
      }

      const report = await this.reports.company(companyId);
      if (this.auth.user()?.id !== user.id) return;

      this.report = report;
    } catch {
      this.errorMessage = 'Could not load financial reports. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
