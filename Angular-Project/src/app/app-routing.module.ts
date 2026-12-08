import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { roleGuard } from './core/auth/auth.guards';
import { PublicLayoutComponent } from './layouts/public-layout/public-layout.component';
import { DashboardLayoutComponent } from './layouts/dashboard-layout/dashboard-layout.component';

// One lazy line per feature module. Owner: Lead.
const routes: Routes = [
  {
    path: 'dashboard',
    component: DashboardLayoutComponent,
    children: [
      { path: 'company', canActivate: [roleGuard(['company', 'provider'])], loadChildren: () => import('./features/dashboard/company/company.module').then((m) => m.CompanyModule) },
      { path: 'admin', canActivate: [roleGuard(['admin'])], loadChildren: () => import('./features/dashboard/admin/admin.module').then((m) => m.AdminModule) },
    ],
  },
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: 'auth', loadChildren: () => import('./features/auth/auth.module').then((m) => m.AuthModule) },
      { path: 'companies', loadChildren: () => import('./features/companies/companies.module').then((m) => m.CompaniesModule) },
      { path: 'products', loadChildren: () => import('./features/marketplace/marketplace.module').then((m) => m.MarketplaceModule) },
      { path: 'rentals', loadChildren: () => import('./features/rentals/rentals.module').then((m) => m.RentalsModule) },
      { path: 'services', loadChildren: () => import('./features/services/services.module').then((m) => m.ServicesModule) },
      { path: 'venues', loadChildren: () => import('./features/venues/venues.module').then((m) => m.VenuesModule) },
      { path: 'catering', loadChildren: () => import('./features/catering/catering.module').then((m) => m.CateringModule) },
      { path: 'events', loadChildren: () => import('./features/events/events.module').then((m) => m.EventsModule) },
      { path: 'cart', loadChildren: () => import('./features/cart/cart.module').then((m) => m.CartModule) },
      { path: 'account', loadChildren: () => import('./features/account/account.module').then((m) => m.AccountModule) },
      { path: 'ai', loadChildren: () => import('./features/ai/ai.module').then((m) => m.AiModule) },
      { path: '', loadChildren: () => import('./features/home/home.module').then((m) => m.HomeModule) },
    ],
  },
  { path: '**', redirectTo: '' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
