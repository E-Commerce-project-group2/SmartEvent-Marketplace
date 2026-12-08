import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { DesignSystemShowcaseComponent } from './pages/design-system-showcase/design-system-showcase.component';

// Development only: app-routing.module.ts adds the /design-system route only when environment.production is false.
const routes: Routes = [{ path: '', component: DesignSystemShowcaseComponent }];

@NgModule({
  declarations: [DesignSystemShowcaseComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class DesignSystemModule {}
