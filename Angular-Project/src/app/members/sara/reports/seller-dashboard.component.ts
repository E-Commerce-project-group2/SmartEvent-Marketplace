import { Component, Input, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthorizationService } from '../../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../core/auth/authorization.models';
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
  styleUrls: ['./dashboard-overview.css', './seller-dashboard.component.css', '../../../features/service-provider/provider-pages-theme.css', '../../../features/service-provider/provider-headings-theme.css'],
})
export class SellerDashboardComponent {
  @Input({ required: true }) title!: string;
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthorizationService);
  private readonly companies = inject(CompanyService);
  private readonly reports = inject(ReportService);
  report: DashboardReport | null = null;
  /** true once confirmed this is a Delivery-category provider's own dashboard (never for an equipment company). */
  isDelivery = false;
  loading = true;
  error = '';

  get isCompany(): boolean { return this.auth.user()?.role === 'company'; }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    const user = this.auth.user();
    this.loading = true;
    this.error = '';
    this.isDelivery = false;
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
      const isDelivery = user.role === 'service_provider' &&
        (await this.authz.context({ fresh: true })).serviceCategorySlug === DELIVERY_CATEGORY_SLUG;
      const companyReport = isDelivery || user.role === 'service_provider' ? null : await this.reports.company(companyId);
      const report = isDelivery ? await this.reports.delivery(companyId) : user.role === 'service_provider'
        ? await this.reports.serviceProvider(companyId) : companyReport!;
      if (this.auth.user()?.id !== user.id) return;

      if (user.role === 'company') {
        const isEquipmentMetric = (label: string) => label !== 'Services' && label !== 'Bookings';
        this.report = {
          ...report,
          metrics: report.metrics.filter(({ label }) => isEquipmentMetric(label)),
          unavailable: report.unavailable.filter(isEquipmentMetric),
        };
      } else {
        this.report = report;
      }
      this.isDelivery = isDelivery;
    } catch {
      this.error = 'Could not load dashboard figures. Try again.';
    } finally {
      this.loading = false;
    }
  }

}
