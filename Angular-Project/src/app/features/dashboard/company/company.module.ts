import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { DashboardHomeComponent } from './pages/dashboard-home/dashboard-home.component';
import { ManageProductsComponent } from './pages/manage-products/manage-products.component';
import { ManageRentalsComponent } from './pages/manage-rentals/manage-rentals.component';
import { InventoryComponent } from './pages/inventory/inventory.component';
import { ManageServicesComponent } from './pages/manage-services/manage-services.component';
import { ManageBookingsComponent } from './pages/manage-bookings/manage-bookings.component';
import { AvailabilityCalendarComponent } from './pages/availability-calendar/availability-calendar.component';
import { ManageOrdersComponent } from './pages/manage-orders/manage-orders.component';
import { FinancialReportsComponent } from './pages/financial-reports/financial-reports.component';
import { CompanyProfileEditComponent } from './pages/company-profile-edit/company-profile-edit.component';

const routes: Routes = [
  { path: '', component: DashboardHomeComponent },
  { path: 'products', component: ManageProductsComponent },
  { path: 'rentals', component: ManageRentalsComponent },
  { path: 'inventory', component: InventoryComponent },
  { path: 'services', component: ManageServicesComponent },
  { path: 'bookings', component: ManageBookingsComponent },
  { path: 'calendar', component: AvailabilityCalendarComponent },
  { path: 'orders', component: ManageOrdersComponent },
  { path: 'reports', component: FinancialReportsComponent },
  { path: 'profile', component: CompanyProfileEditComponent },
];

@NgModule({
  declarations: [
    DashboardHomeComponent,
    ManageProductsComponent,
    ManageRentalsComponent,
    InventoryComponent,
    ManageServicesComponent,
    ManageBookingsComponent,
    AvailabilityCalendarComponent,
    ManageOrdersComponent,
    FinancialReportsComponent,
    CompanyProfileEditComponent,
  ],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class CompanyModule {}
