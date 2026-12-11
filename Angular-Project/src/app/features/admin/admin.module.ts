import { AdminRisksComponent } from '../../core/integration/admin-risks.component';
import { AdminAccessLogComponent } from '../../core/integration/admin-access-log.component';
import { AdminDeliveryComponent } from '../../core/integration/admin-delivery.component';
import { AdminRfqComponent } from '../../core/integration/admin-rfq.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { AdminHomeComponent } from './pages/admin-home/admin-home.component';
import { AdminManageUsersComponent } from './pages/admin-manage-users/admin-manage-users.component';
import { AdminManageCompaniesComponent } from './pages/admin-manage-companies/admin-manage-companies.component';
import { AdminManageProductsComponent } from './pages/admin-manage-products/admin-manage-products.component';
import { AdminManageServicesVenuesComponent } from './pages/admin-manage-services-venues/admin-manage-services-venues.component';
import { AdminManageCategoriesComponent } from './pages/admin-manage-categories/admin-manage-categories.component';
import { AdminManageOrdersRentalsComponent } from './pages/admin-manage-orders-rentals/admin-manage-orders-rentals.component';
import { AdminManageBookingsComponent } from './pages/admin-manage-bookings/admin-manage-bookings.component';
import { AdminReportsAnalyticsComponent } from './pages/admin-reports-analytics/admin-reports-analytics.component';
import { AdminContactInboxComponent } from './pages/admin-contact-inbox/admin-contact-inbox.component';
import { AdminEventsComponent } from './pages/admin-events/admin-events.component';
import { NotificationCenterComponent } from '../../members/sara/notifications/notification-center.component';
import { ReportSummaryComponent } from '../../members/sara/reports/report-summary.component';
import { ReportToolsComponent } from '../../members/sara/reports/report-tools.component';
import { DashboardIconComponent } from '../../members/sara/reports/dashboard-icon.component';
import { AdminOperationsComponent } from './admin-operations.component';
import { AdminAiReviewComponent } from './admin-ai-review.component';
import { AdminMasterOrdersComponent } from './admin-master-orders.component';
import { AdminAiAuditComponent } from './admin-ai-audit.component';
import { AdminAiStatusComponent } from './admin-ai-status.component';
import { AdminInventoryReviewComponent } from './admin-inventory-review.component';
import { AdminReviewModerationComponent } from './admin-review-moderation.component';
import { AdminProviderCategoriesComponent } from './admin-provider-categories.component';

const routes: Routes = [
  { path: '', component: AdminHomeComponent },
  { path: 'users', component: AdminManageUsersComponent },
  { path: 'companies', component: AdminManageCompaniesComponent },
  { path: 'products', component: AdminManageProductsComponent },
  { path: 'inventory-review', component: AdminInventoryReviewComponent },
  { path: 'reviews', component: AdminReviewModerationComponent, data: { adminTool: true } },
  { path: 'services-venues', component: AdminManageServicesVenuesComponent },
  { path: 'categories', component: AdminManageCategoriesComponent },
  { path: 'provider-categories', component: AdminProviderCategoriesComponent, data: { adminTool: true } },
  { path: 'orders-rentals', component: AdminManageOrdersRentalsComponent },
  { path: 'bookings', component: AdminManageBookingsComponent },
  { path: 'events', component: AdminEventsComponent },
  { path: 'events/:id', component: AdminEventsComponent },
  { path: 'reports', component: AdminReportsAnalyticsComponent },
  { path: 'contact', component: AdminContactInboxComponent, data: { adminTool: true } },
  { path: 'notifications', component: NotificationCenterComponent, data: { adminTool: true } },
  { path: 'ai-status', component: AdminAiStatusComponent, data: { adminTool: true } },
  { path: 'ai-audit', component: AdminAiAuditComponent, data: { adminTool: true } },
  { path: 'master-orders', component: AdminMasterOrdersComponent, data: { adminTool: true, transactionOversight: true } },
  { path: 'rfqs', component: AdminRfqComponent, data: { adminTool: true } },
  { path: 'delivery', component: AdminDeliveryComponent, data: { adminTool: true, transactionOversight: true } },
  { path: 'risks', component: AdminRisksComponent, data: { adminTool: true, transactionOversight: true } },
  { path: 'access', component: AdminAccessLogComponent },
];

@NgModule({
  declarations: [
    AdminHomeComponent,
    AdminManageUsersComponent,
    AdminManageCompaniesComponent,
    AdminManageProductsComponent,
    AdminManageServicesVenuesComponent,
    AdminManageCategoriesComponent,
    AdminManageOrdersRentalsComponent,
    AdminManageBookingsComponent,
    AdminReportsAnalyticsComponent,
    AdminContactInboxComponent,
  ],
  imports: [SharedModule, ReportSummaryComponent, ReportToolsComponent, AdminOperationsComponent, AdminAiReviewComponent,
    AdminEventsComponent, DashboardIconComponent, RouterModule.forChild(routes)],
})
export class AdminModule {}
