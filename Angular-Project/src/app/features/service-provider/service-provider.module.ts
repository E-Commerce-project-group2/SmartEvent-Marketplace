import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CompanyProfileEditComponent } from '../company/pages/company-profile-edit/company-profile-edit.component';
import { ServiceProviderHomeComponent } from './pages/service-provider-home/service-provider-home.component';
import { ServiceProviderManageServicesComponent } from './pages/service-provider-manage-services/service-provider-manage-services.component';
import { ServiceProviderManageBookingsComponent } from './pages/service-provider-manage-bookings/service-provider-manage-bookings.component';
import { ServiceProviderAvailabilityCalendarComponent } from './pages/service-provider-availability-calendar/service-provider-availability-calendar.component';
import { DanaDeliveryManagementComponent } from '../../members/dana/delivery/delivery-management.component';

const routes: Routes = [
  { path: '', component: ServiceProviderHomeComponent },
  { path: 'services', component: ServiceProviderManageServicesComponent },
  { path: 'bookings', component: ServiceProviderManageBookingsComponent },
  { path: 'deliveries', component: DanaDeliveryManagementComponent },
  { path: 'calendar', component: ServiceProviderAvailabilityCalendarComponent },
  { path: 'profile', component: CompanyProfileEditComponent },
];

@NgModule({
  declarations: [
    ServiceProviderHomeComponent,
    ServiceProviderManageServicesComponent,
    ServiceProviderManageBookingsComponent,
    ServiceProviderAvailabilityCalendarComponent,
    DanaDeliveryManagementComponent,
  ],
  imports: [SharedModule, CompanyProfileEditComponent, RouterModule.forChild(routes)],
})
export class ServiceProviderModule {}
