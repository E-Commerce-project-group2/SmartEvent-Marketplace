import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SignaturePadComponent } from '../../../core/integration/e-signature/signature-pad.component';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { MyRentalsComponent } from './pages/my-rentals/my-rentals.component';
import { RentalDetailsComponent } from './pages/rental-details/rental-details.component';
import { RentalCheckoutComponent } from './pages/rental-checkout/rental-checkout.component';
import { RentalConfirmationComponent } from './pages/rental-confirmation/rental-confirmation.component';
import { RentalOrderDetailsComponent } from './pages/rental-order-details/rental-order-details.component';

const routes: Routes = [
  { path: '', component: MyRentalsComponent, canActivate: [authGuard] },
  { path: 'new/:productId', component: RentalDetailsComponent, canActivate: [authGuard] },
  { path: 'checkout', component: RentalCheckoutComponent, canActivate: [authGuard] },
  { path: 'confirmation/:id', component: RentalConfirmationComponent, canActivate: [authGuard] },
  { path: 'order/:id', component: RentalOrderDetailsComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    MyRentalsComponent,
    RentalDetailsComponent,
    RentalCheckoutComponent,
    RentalConfirmationComponent,
    RentalOrderDetailsComponent,
  ],
  imports: [SharedModule, SignaturePadComponent, RouterModule.forChild(routes)],
})
export class RentalsModule {}
