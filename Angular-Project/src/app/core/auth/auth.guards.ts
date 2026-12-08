import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import type { UserRole } from './auth.models';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? true : inject(Router).createUrlTree(['/auth/login']);
};

export const roleGuard =
  (roles: UserRole[]): CanActivateFn =>
  () =>
    inject(AuthService).hasRole(roles) ? true : inject(Router).createUrlTree(['/']);
