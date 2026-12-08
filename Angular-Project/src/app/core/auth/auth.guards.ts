import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import type { UserRole } from './auth.models';

/** Client-side only: hides pages, it is not real protection (see TASKS.md section 4). */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.isLoggedIn()
    ? true
    : router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
};

export const roleGuard =
  (roles: UserRole[]): CanActivateFn =>
  async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.whenReady();
    if (auth.hasRole(roles)) return true;
    // a company or provider that is not approved yet sees its status page instead of a dead end
    return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/']);
  };
