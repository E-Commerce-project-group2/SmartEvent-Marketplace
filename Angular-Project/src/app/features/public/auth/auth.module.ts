import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../../shared/shared.module';
import { LoginComponent } from './pages/login/login.component';
import { PendingComponent } from './pages/pending/pending.component';
import { authGuard } from '../../../core/auth/auth.guards';
import { RegisterComponent } from './pages/register/register.component';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'pending', component: PendingComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    LoginComponent,
    RegisterComponent,
    PendingComponent,
  ],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class AuthModule {}
