import { DeliveryContractsComponent } from '../../core/integration/delivery-contracts.component';
import { ProviderFinanceComponent } from '../../core/integration/provider-finance.component';
import { BookingMilestonesComponent } from '../../core/integration/booking-milestones.component';
import { ProviderContractsComponent } from '../../core/integration/provider-contracts.component';
import { SupplierRfqComponent } from '../../core/integration/supplier-rfq.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CompanyProfileEditComponent } from '../company/pages/company-profile-edit/company-profile-edit.component';
import { ServiceProviderHomeComponent } from './pages/service-provider-home/service-provider-home.component';
import { ServiceProviderManageServicesComponent } from './pages/service-provider-manage-services/service-provider-manage-services.component';
import { DesignStylePickerComponent } from './components/design-style-picker/design-style-picker.component';
import { ServiceProviderManageBookingsComponent } from './pages/service-provider-manage-bookings/service-provider-manage-bookings.component';
import { ServiceProviderAvailabilityCalendarComponent } from './pages/service-provider-availability-calendar/service-provider-availability-calendar.component';
import { DanaDeliveryManagementComponent } from '../../members/dana/delivery/delivery-management.component';
import { categoryExcludedGuard, categoryGuard } from '../../core/auth/auth.guards';
import { DELIVERY_CATEGORY_SLUG } from '../../core/auth/authorization.models';

const routes: Routes = [
  { path: '', component: ServiceProviderHomeComponent },
  { path: 'services', component: ServiceProviderManageServicesComponent },
  { path: 'bookings', component: ServiceProviderManageBookingsComponent },
  // Delivery providers only: shipments they execute, the contracts behind them, and their fleet.
  { path: 'deliveries', component: DanaDeliveryManagementComponent, canActivate: [categoryGuard([DELIVERY_CATEGORY_SLUG])] },
  { path: 'delivery-contracts', component: ProviderContractsComponent, canActivate: [categoryGuard([DELIVERY_CATEGORY_SLUG])] },
  { path: 'delivery-trips', redirectTo: 'deliveries', pathMatch: 'full' },
  // Other service-provider categories: contracts and the two shipment stages have separate sidebar pages.
  { path: 'delivery', component: DeliveryContractsComponent, data: { deliveryView: 'contracts' }, canActivate: [categoryExcludedGuard([DELIVERY_CATEGORY_SLUG])] },
  { path: 'delivery-shipments', component: DeliveryContractsComponent, data: { deliveryView: 'requests' }, canActivate: [categoryExcludedGuard([DELIVERY_CATEGORY_SLUG])] },
  { path: 'requested-shipments', component: DeliveryContractsComponent, data: { deliveryView: 'tracking' }, canActivate: [categoryExcludedGuard([DELIVERY_CATEGORY_SLUG])] },
  { path: 'calendar', component: ServiceProviderAvailabilityCalendarComponent },
  { path: 'profile', component: CompanyProfileEditComponent },
  { path: 'quote-requests', component: SupplierRfqComponent },
  { path: 'reports', component: ProviderFinanceComponent },
];

@NgModule({
  declarations: [
    ServiceProviderHomeComponent,
    ServiceProviderManageServicesComponent,
    DesignStylePickerComponent,
    ServiceProviderManageBookingsComponent,
    ServiceProviderAvailabilityCalendarComponent,
    DanaDeliveryManagementComponent,
  ],
  imports: [SharedModule, CompanyProfileEditComponent, BookingMilestonesComponent, RouterModule.forChild(routes)],
})
export class ServiceProviderModule {}
