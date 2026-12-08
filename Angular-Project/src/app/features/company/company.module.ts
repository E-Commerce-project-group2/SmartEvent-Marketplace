import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CompanyHomeComponent } from './pages/company-home/company-home.component';
import { CompanyManageProductsComponent } from './pages/company-manage-products/company-manage-products.component';
import { CompanyManageRentalsComponent } from './pages/company-manage-rentals/company-manage-rentals.component';
import { CompanyInventoryComponent } from './pages/company-inventory/company-inventory.component';
import { CompanyManageOrdersComponent } from './pages/company-manage-orders/company-manage-orders.component';
import { CompanyFinancialReportsComponent } from './pages/company-financial-reports/company-financial-reports.component';
import { CompanyProfileEditComponent } from './pages/company-profile-edit/company-profile-edit.component';

const routes: Routes = [
  { path: '', component: CompanyHomeComponent },
  { path: 'products', component: CompanyManageProductsComponent },
  { path: 'rentals', component: CompanyManageRentalsComponent },
  { path: 'inventory', component: CompanyInventoryComponent },
  { path: 'orders', component: CompanyManageOrdersComponent },
  { path: 'reports', component: CompanyFinancialReportsComponent },
  { path: 'profile', component: CompanyProfileEditComponent },
];

@NgModule({
  declarations: [
    CompanyHomeComponent,
    CompanyManageProductsComponent,
    CompanyManageRentalsComponent,
    CompanyInventoryComponent,
    CompanyManageOrdersComponent,
    CompanyFinancialReportsComponent,
    CompanyProfileEditComponent,
  ],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class CompanyModule {}
