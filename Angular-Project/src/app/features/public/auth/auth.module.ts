import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { LoginComponent } from './pages/login/login.component';
import { PendingComponent } from './pages/pending/pending.component';
import { ForbiddenComponent } from './pages/forbidden/forbidden.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';
import { BiometricSettingsComponent } from '../../../shared/ui/biometric-settings/biometric-settings.component';
import { BiometricVisualComponent } from '../../../shared/ui/biometric-visual/biometric-visual.component';
import { FaceCaptureComponent } from '../../../shared/ui/face-capture/face-capture.component';
import { authGuard, enrollGuard } from '../../../core/auth/auth.guards';
import { AuthShellComponent } from './auth-shell.component';
import { EnrollComponent } from './pages/enroll/enroll.component';
import { RegisterComponent } from './pages/register/register.component';
import { CompanyProfileEditComponent } from '../../company/pages/company-profile-edit/company-profile-edit.component';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'enroll', component: EnrollComponent, canActivate: [enrollGuard] },
  { path: 'reset-password', component: ResetPasswordComponent },
  { path: 'forbidden', component: ForbiddenComponent },
  { path: 'pending/edit', component: CompanyProfileEditComponent, canActivate: [authGuard] },
  { path: 'pending', component: PendingComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    LoginComponent,
    RegisterComponent,
    EnrollComponent,
    PendingComponent,
    ForbiddenComponent,
    ResetPasswordComponent,
  ],
  imports: [
    SharedModule,
    AuthShellComponent,
    BiometricSettingsComponent,
    BiometricVisualComponent,
    FaceCaptureComponent,
    CompanyProfileEditComponent,
    RouterModule.forChild(routes),
  ],
})
export class AuthModule {}
