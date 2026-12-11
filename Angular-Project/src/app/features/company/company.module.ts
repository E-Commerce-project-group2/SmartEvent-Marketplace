import { SupplierRfqComponent } from '../../core/integration/supplier-rfq.component';
import { EquipmentCalendarComponent } from '../../core/integration/equipment-calendar.component';
import { CompanyRefundsComponent } from '../../core/integration/refund-policy.component';
import { CompanyDisputesComponent } from '../../core/integration/disputes/company-disputes.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { ImageUrlFieldComponent } from '../../shared/components/image-url-field/image-url-field.component';
import { SafeImageComponent } from '../../shared/components/safe-image/safe-image.component';
import { DeliveryContractsComponent } from '../../core/integration/delivery-contracts.component';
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
  { path: 'delivery', component: DeliveryContractsComponent },
  { path: 'disputes', component: CompanyDisputesComponent },
  { path: 'quote-requests', component: SupplierRfqComponent },
  { path: 'calendar', component: EquipmentCalendarComponent },
  { path: 'refunds', component: CompanyRefundsComponent },
];

@NgModule({
  declarations: [
    CompanyHomeComponent,
    CompanyManageProductsComponent,
    CompanyManageRentalsComponent,
    CompanyInventoryComponent,
    CompanyManageOrdersComponent,
    CompanyFinancialReportsComponent,
  ],
  imports: [SharedModule, ImageUrlFieldComponent, SafeImageComponent, CompanyProfileEditComponent, RouterModule.forChild(routes)],
})
export class CompanyModule {}
