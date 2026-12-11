import { NgModule } from '@angular/core';
import { SharedModule } from '../shared/shared.module';
import { PublicLayoutComponent } from './public-layout/public-layout.component';
import { DashboardLayoutComponent } from './dashboard-layout/dashboard-layout.component';
import { NavbarComponent } from './navbar/navbar.component';
import { FooterComponent } from './footer/footer.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { TopbarComponent } from './topbar/topbar.component';
import { DashboardIconComponent } from '../members/sara/reports/dashboard-icon.component';

@NgModule({
  declarations: [
    PublicLayoutComponent,
    DashboardLayoutComponent,
    NavbarComponent,
    FooterComponent,
    SidebarComponent,
    TopbarComponent,
  ],
  imports: [SharedModule, DashboardIconComponent],
  exports: [PublicLayoutComponent, DashboardLayoutComponent],
})
export class LayoutsModule {}
