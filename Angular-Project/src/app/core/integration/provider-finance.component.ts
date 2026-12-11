import { Component } from '@angular/core';
import { SellerActivityReportComponent } from '../../members/sara/reports/seller-activity-report.component';
import { SharedModule } from '../../shared/shared.module';

@Component({
  selector: 'app-provider-finance',
  standalone: true,
  imports: [SharedModule, SellerActivityReportComponent],
  styleUrls: ['../../features/service-provider/provider-pages-theme.css', '../../features/service-provider/provider-headings-theme.css'],
  template: `
    <main class="page-container provider-report-page">
    <app-page-header class="provider-page-heading" [title]="'dash.reports' | t"></app-page-header>
    <app-seller-activity-report [provider]="true"></app-seller-activity-report>
    </main>
  `,
})
export class ProviderFinanceComponent {}
