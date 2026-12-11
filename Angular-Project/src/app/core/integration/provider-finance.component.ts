import { Component } from '@angular/core';
import { SellerActivityReportComponent } from '../../members/sara/reports/seller-activity-report.component';
import { SharedModule } from '../../shared/shared.module';

@Component({
  selector: 'app-provider-finance',
  standalone: true,
  imports: [SharedModule, SellerActivityReportComponent],
  template: `
    <app-page-header [title]="'dash.reports' | t"></app-page-header>
    <app-seller-activity-report [provider]="true"></app-seller-activity-report>
  `,
})
export class ProviderFinanceComponent {}
