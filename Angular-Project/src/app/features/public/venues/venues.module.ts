import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { VenuesListingComponent } from './pages/venues-listing/venues-listing.component';
import { VenueBookingComponent } from './pages/venue-booking/venue-booking.component';
import { VenueDetailsComponent } from './pages/venue-details/venue-details.component';
import { BookingRequestFormComponent } from '../../../members/dana/components/booking-request-form.component';
import { ReviewPanelComponent } from '../../../members/nada/reviews/review-panel.component';
import { WishlistToggleComponent } from '../../../members/nada/wishlist/wishlist-toggle.component';

const routes: Routes = [
  { path: '', component: VenuesListingComponent },
  { path: ':id/book', component: VenueBookingComponent, canActivate: [authGuard] },
  { path: ':id', component: VenueDetailsComponent },
];

@NgModule({
  declarations: [
    VenuesListingComponent,
    VenueBookingComponent,
    VenueDetailsComponent,
  ],
  imports: [SharedModule, BookingRequestFormComponent, ReviewPanelComponent, WishlistToggleComponent, RouterModule.forChild(routes)],
})
export class VenuesModule {}
