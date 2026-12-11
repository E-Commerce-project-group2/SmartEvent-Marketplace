import { BookingMilestonesComponent } from '../../../core/integration/booking-milestones.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { ServicesListingComponent } from './pages/services-listing/services-listing.component';
import { MyBookingsComponent } from './pages/my-bookings/my-bookings.component';
import { ServiceBookingComponent } from './pages/service-booking/service-booking.component';
import { ServiceDetailsComponent } from './pages/service-details/service-details.component';
import { ServicePortfolioComponent } from './components/service-portfolio/service-portfolio.component';
import { BookingRequestFormComponent } from '../../../members/dana/components/booking-request-form.component';
import { ReviewPanelComponent } from '../../../members/nada/reviews/review-panel.component';
import { WishlistToggleComponent } from '../../../members/nada/wishlist/wishlist-toggle.component';

const routes: Routes = [
  { path: '', component: ServicesListingComponent },
  { path: 'my-bookings', component: MyBookingsComponent, canActivate: [authGuard] },
  { path: ':id/book', component: ServiceBookingComponent, canActivate: [authGuard] },
  { path: ':id', component: ServiceDetailsComponent },
];

@NgModule({
  declarations: [
    ServicesListingComponent,
    MyBookingsComponent,
    ServiceBookingComponent,
    ServiceDetailsComponent,
    ServicePortfolioComponent,
  ],
  imports: [SharedModule, BookingRequestFormComponent, BookingMilestonesComponent, ReviewPanelComponent, WishlistToggleComponent, RouterModule.forChild(routes)],
})
export class ServicesModule {}
