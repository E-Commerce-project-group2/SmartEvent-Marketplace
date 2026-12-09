import { Component } from '@angular/core';
import { SellerDashboardComponent } from '../../../../members/sara/reports/seller-dashboard.component';

@Component({
  selector: 'app-service-provider-home',
  standalone: false,
  templateUrl: './service-provider-home.component.html',
  styleUrls: ['./service-provider-home.component.css'],
})
export class ServiceProviderHomeComponent {
  readonly dashboard = SellerDashboardComponent;
  readonly dashboardInputs = { title: 'Service provider dashboard' };
}
