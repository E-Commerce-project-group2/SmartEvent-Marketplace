import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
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
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class CompaniesModule {}
