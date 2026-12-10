import { ReviewPanelComponent } from '../../../members/nada/reviews/review-panel.component';
import { SupplierScoreComponent } from '../../../core/integration/supplier-score.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { CompanyCardComponent } from '../../../shared/ui/company-card/company-card.component';
import { CompaniesListingComponent } from './pages/companies-listing/companies-listing.component';
import { DeliveryPartnersComponent } from './pages/delivery-partners/delivery-partners.component';
import { CompanyProfileComponent } from './pages/company-profile/company-profile.component';

const routes: Routes = [
  { path: '', component: CompaniesListingComponent },
  { path: 'delivery-partners', component: DeliveryPartnersComponent },
  { path: ':id', component: CompanyProfileComponent },
];

@NgModule({
  declarations: [
    CompaniesListingComponent,
    CompanyProfileComponent,
    DeliveryPartnersComponent,
  ],
  imports: [SharedModule, CompanyCardComponent, SupplierScoreComponent, ReviewPanelComponent, RouterModule.forChild(routes)],
})
export class CompaniesModule {}
