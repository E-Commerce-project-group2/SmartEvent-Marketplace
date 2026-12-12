import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard, roleGuard } from '../../../core/auth/auth.guards';
import { BiometricSettingsComponent } from '../../../shared/ui/biometric-settings/biometric-settings.component';
import { MyProfileComponent } from './pages/my-profile/my-profile.component';
import { MyAddressesComponent } from './pages/my-addresses/my-addresses.component';
import { MyDepositsComponent } from '../../../core/integration/refund-policy.component';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews.component';

const routes: Routes = [
  { path: '', component: MyProfileComponent, canActivate: [authGuard] },
  { path: 'addresses', component: MyAddressesComponent, canActivate: [authGuard] },
  { path: 'reviews', component: MyReviewsComponent, canActivate: [authGuard] },
  { path: 'deposits', component: MyDepositsComponent, canActivate: [authGuard] },
  {
    path: 'notifications',
    canActivate: [roleGuard(['customer'])],
    loadComponent: () => import('../../../members/sara/notifications/notification-center.component').then((m) => m.NotificationCenterComponent),
  },
];

@NgModule({
  declarations: [
    MyProfileComponent,
    MyAddressesComponent,
    MyReviewsComponent,
  ],
  imports: [SharedModule, BiometricSettingsComponent, RouterModule.forChild(routes)],
})
export class AccountModule {}
