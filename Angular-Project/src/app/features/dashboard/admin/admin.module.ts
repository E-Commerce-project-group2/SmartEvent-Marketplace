import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { AdminHomeComponent } from './pages/admin-home/admin-home.component';
import { ManageUsersComponent } from './pages/manage-users/manage-users.component';
import { ManageCompaniesComponent } from './pages/manage-companies/manage-companies.component';
import { AdminManageProductsComponent } from './pages/manage-products/manage-products.component';
import { ManageServicesVenuesComponent } from './pages/manage-services-venues/manage-services-venues.component';
import { ManageCategoriesComponent } from './pages/manage-categories/manage-categories.component';
import { ManageOrdersRentalsComponent } from './pages/manage-orders-rentals/manage-orders-rentals.component';
import { AdminManageBookingsComponent } from './pages/manage-bookings/manage-bookings.component';
import { ReportsAnalyticsComponent } from './pages/reports-analytics/reports-analytics.component';

const routes: Routes = [
  { path: '', component: AdminHomeComponent },
  { path: 'users', component: ManageUsersComponent },
  { path: 'companies', component: ManageCompaniesComponent },
  { path: 'products', component: AdminManageProductsComponent },
  { path: 'services-venues', component: ManageServicesVenuesComponent },
  { path: 'categories', component: ManageCategoriesComponent },
  { path: 'orders-rentals', component: ManageOrdersRentalsComponent },
  { path: 'bookings', component: AdminManageBookingsComponent },
  { path: 'reports', component: ReportsAnalyticsComponent },
];

@NgModule({
  declarations: [
    AdminHomeComponent,
    ManageUsersComponent,
    ManageCompaniesComponent,
    AdminManageProductsComponent,
    ManageServicesVenuesComponent,
    ManageCategoriesComponent,
    ManageOrdersRentalsComponent,
    AdminManageBookingsComponent,
    ReportsAnalyticsComponent,
  ],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class AdminModule {}
