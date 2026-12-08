import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { CompanyCardComponent } from '../../../shared/ui/company-card/company-card.component';
import { CompaniesListingComponent } from './pages/companies-listing/companies-listing.component';
import { CompanyProfileComponent } from './pages/company-profile/company-profile.component';

const routes: Routes = [
  { path: '', component: CompaniesListingComponent },
  { path: ':id', component: CompanyProfileComponent },
];

@NgModule({
  declarations: [
    CompaniesListingComponent,
    CompanyProfileComponent,
  ],
  imports: [SharedModule, CompanyCardComponent, RouterModule.forChild(routes)],
})
export class CompaniesModule {}
