import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guards';
import { PublicLayoutComponent } from './layouts/public-layout/public-layout.component';
import { DashboardLayoutComponent } from './layouts/dashboard-layout/dashboard-layout.component';
import { environment } from '../environments/environment';

// Design system reference page: development builds only. It is never linked from a menu and is not in production builds.
const devRoutes: Routes = environment.production
  ? []
  : [{ path: 'design-system', loadChildren: () => import('./features/design-system/design-system.module').then((m) => m.DesignSystemModule) }];

const loadNotifications = () => import('./members/sara/notifications/notification-center.component')
  .then((m) => m.NotificationCenterComponent);

// One lazy line per feature module. Owner: Lead.
const routes: Routes = [
  {
    path: 'dashboard',
    component: DashboardLayoutComponent,
    children: [
      { path: 'company/notifications', canActivate: [roleGuard(['company'])], loadComponent: loadNotifications },
      { path: 'service-provider/notifications', canActivate: [roleGuard(['service_provider'])], loadComponent: loadNotifications },
      { path: 'company', canActivate: [roleGuard(['company'])], loadChildren: () => import('./features/company/company.module').then((m) => m.CompanyModule) },
      { path: 'service-provider', canActivate: [roleGuard(['service_provider'])], loadChildren: () => import('./features/service-provider/service-provider.module').then((m) => m.ServiceProviderModule) },
      { path: 'admin', canActivate: [roleGuard(['admin'])], loadChildren: () => import('./features/admin/admin.module').then((m) => m.AdminModule) },
    ],
  },
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      ...devRoutes,
      { path: 'auth', loadChildren: () => import('./features/public/auth/auth.module').then((m) => m.AuthModule) },
      { path: 'companies', loadChildren: () => import('./features/public/companies/companies.module').then((m) => m.CompaniesModule) },
      { path: 'products', loadChildren: () => import('./features/public/marketplace/marketplace.module').then((m) => m.MarketplaceModule) },
      { path: 'rentals', loadChildren: () => import('./features/customer/rentals/rentals.module').then((m) => m.RentalsModule) },
      { path: 'services', loadChildren: () => import('./features/public/services/services.module').then((m) => m.ServicesModule) },
      { path: 'venues', loadChildren: () => import('./features/public/venues/venues.module').then((m) => m.VenuesModule) },
      { path: 'catering', loadChildren: () => import('./features/public/catering/catering.module').then((m) => m.CateringModule) },
      { path: 'events', loadChildren: () => import('./features/customer/events/events.module').then((m) => m.EventsModule) },
      { path: 'cart', loadChildren: () => import('./features/customer/cart/cart.module').then((m) => m.CartModule) },
      { path: 'account', loadChildren: () => import('./features/customer/account/account.module').then((m) => m.AccountModule) },
      { path: 'ai', loadChildren: () => import('./features/ai/ai.module').then((m) => m.AiModule) },
      { path: 'delivery-changes/:id', canActivate: [authGuard], loadComponent: () => import('./core/integration/delivery-change.component').then((m) => m.DeliveryChangeComponent) },
      { path: '', loadChildren: () => import('./features/public/home/home.module').then((m) => m.HomeModule) },
    ],
  },
  { path: '**', redirectTo: '' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
