import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { LoginComponent } from './pages/login/login.component';
import { PendingComponent } from './pages/pending/pending.component';
import { ForbiddenComponent } from './pages/forbidden/forbidden.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';
import { FaceCaptureComponent } from '../../../shared/ui/face-capture/face-capture.component';
import { authGuard } from '../../../core/auth/auth.guards';
import { RegisterComponent } from './pages/register/register.component';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'reset-password', component: ResetPasswordComponent },
  { path: 'forbidden', component: ForbiddenComponent },
  { path: 'pending', component: PendingComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    LoginComponent,
    RegisterComponent,
    PendingComponent,
    ForbiddenComponent,
    ResetPasswordComponent,
  ],
  imports: [SharedModule, FaceCaptureComponent, RouterModule.forChild(routes)],
})
export class AuthModule {}
