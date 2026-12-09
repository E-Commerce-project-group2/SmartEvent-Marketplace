import { Component } from '@angular/core';
import { SellerDashboardComponent } from '../../../../members/sara/reports/seller-dashboard.component';

@Component({
  selector: 'app-company-home',
  standalone: false,
  templateUrl: './company-home.component.html',
  styleUrls: ['./company-home.component.css'],
})
export class CompanyHomeComponent {
  readonly dashboard = SellerDashboardComponent;
  readonly dashboardInputs = { title: 'Company dashboard' };
}
