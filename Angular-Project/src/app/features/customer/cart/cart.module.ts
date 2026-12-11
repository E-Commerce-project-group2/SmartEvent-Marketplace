import { PreCheckoutReviewComponent } from '../../../core/integration/pre-checkout-review.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard, roleGuard } from '../../../core/auth/auth.guards';
import { CartComponent } from './pages/cart/cart.component';
import { CheckoutComponent } from './pages/checkout/checkout.component';
import { PaymentComponent } from './pages/payment/payment.component';
import { OrderConfirmationComponent } from './pages/order-confirmation/order-confirmation.component';
import { MyOrdersComponent } from './pages/my-orders/my-orders.component';
import { OrderDetailsComponent } from './pages/order-details/order-details.component';

const routes: Routes = [
  // Guest shopping: anyone may view and change the cart. Checkout and payment need a signed-in customer; a guest is sent to
  // sign in and returns to the page asked for (the guest cart is merged into the customer's cart at sign in).
  { path: '', component: CartComponent },
  { path: 'checkout', component: CheckoutComponent, canActivate: [roleGuard(['customer'])] },
  { path: 'payment', component: PaymentComponent, canActivate: [roleGuard(['customer'])] },
  { path: 'confirmation/:id', component: OrderConfirmationComponent, canActivate: [authGuard] },
  { path: 'orders', component: MyOrdersComponent, canActivate: [authGuard] },
  { path: 'orders/:id', component: OrderDetailsComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    CartComponent,
    CheckoutComponent,
    PaymentComponent,
    OrderConfirmationComponent,
    MyOrdersComponent,
    OrderDetailsComponent,
  ],
  imports: [SharedModule, RouterModule.forChild(routes), PreCheckoutReviewComponent],
})
export class CartModule {}
