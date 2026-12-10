import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { CompanyCardComponent } from '../../../shared/ui/company-card/company-card.component';
import { ProductsListingComponent } from './pages/products-listing/products-listing.component';
import { CompareProductsComponent } from './pages/compare-products/compare-products.component';
import { WishlistComponent } from './pages/wishlist/wishlist.component';
import { AdvancedSearchComponent } from './pages/advanced-search/advanced-search.component';
import { ProductDetailsComponent } from './pages/product-details/product-details.component';
import { SafeImageComponent } from '../../../shared/components/safe-image/safe-image.component';
import { PackageDetailsComponent } from '../../../members/abdallah/products/package-details/package-details.component';
import { PackageCustomizeComponent } from '../../../core/integration/package-customize.component';
import { ProductSearchSectionComponent } from '../../../members/abdallah/search/product-search-section.component';
import { WishlistToggleComponent } from '../../../members/nada/wishlist/wishlist-toggle.component';
import { ReviewPanelComponent } from '../../../members/nada/reviews/review-panel.component';
import { CommentThreadComponent } from '../../../members/nada/reviews/comment-thread.component';
import { AddToEventModule } from '../../customer/events/components/add-to-event/add-to-event.module';

const routes: Routes = [
  { path: '', component: ProductsListingComponent },
  { path: 'compare', component: CompareProductsComponent },
  { path: 'wishlist', component: WishlistComponent, canActivate: [authGuard] },
  { path: 'search', component: AdvancedSearchComponent },
  { path: ':id/customize', component: PackageCustomizeComponent },
  { path: ':id', component: ProductDetailsComponent },
];

@NgModule({
  declarations: [
    ProductsListingComponent,
    CompareProductsComponent,
    WishlistComponent,
    AdvancedSearchComponent,
    ProductDetailsComponent,
    ProductSearchSectionComponent,
    PackageDetailsComponent,
    PackageCustomizeComponent,
  ],
  imports: [SafeImageComponent, SharedModule, CompanyCardComponent, WishlistToggleComponent, ReviewPanelComponent, CommentThreadComponent, AddToEventModule, RouterModule.forChild(routes)],
})
export class MarketplaceModule {}
