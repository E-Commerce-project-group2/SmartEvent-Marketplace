import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { CateringListingComponent } from './pages/catering-listing/catering-listing.component';
import { CateringBookingComponent } from './pages/catering-booking/catering-booking.component';
import { CateringDetailsComponent } from './pages/catering-details/catering-details.component';
import { BookingRequestFormComponent } from '../../../members/dana/components/booking-request-form.component';
import { ReviewPanelComponent } from '../../../members/nada/reviews/review-panel.component';
import { WishlistToggleComponent } from '../../../members/nada/wishlist/wishlist-toggle.component';

const routes: Routes = [
  { path: '', component: CateringListingComponent },
  { path: ':id/book', component: CateringBookingComponent, canActivate: [authGuard] },
  { path: ':id', component: CateringDetailsComponent },
];

@NgModule({
  declarations: [
    CateringListingComponent,
    CateringBookingComponent,
    CateringDetailsComponent,
  ],
  imports: [SharedModule, BookingRequestFormComponent, ReviewPanelComponent, WishlistToggleComponent, RouterModule.forChild(routes)],
})
export class CateringModule {}
