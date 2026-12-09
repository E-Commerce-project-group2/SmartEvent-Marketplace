import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import { AuthorizationService } from './authorization.service';
import type { ServiceCategorySlug } from './authorization.models';
import type { UserRole } from './auth.models';

/** Client-side only: hides pages, it is not real protection (see TASKS.md section 4). */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  if (!auth.isLoggedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
  if (auth.needsEmailVerification()) return router.createUrlTree(['/auth/verify-email']); // protected access needs a verified email
  return auth.needsEnrollment() ? router.createUrlTree(['/auth/enroll']) : true;
};

/** The enrollment page itself: signed in, but without the "finish enrollment" redirect. */
export const enrollGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.isLoggedIn() ? true : router.createUrlTree(['/auth/login']);
};

export const roleGuard =
  (roles: UserRole[]): CanActivateFn =>
  async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.whenReady();
    if (auth.isLoggedIn() && auth.needsEmailVerification()) return router.createUrlTree(['/auth/verify-email']);
    if (auth.needsEnrollment()) return router.createUrlTree(['/auth/enroll']);
    if (auth.hasRole(roles)) return true;
    if (!auth.isLoggedIn()) {
      return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
    }
    // a company or provider that is not approved yet sees its status page; any other wrong role gets the 403 page
    return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/auth/forbidden']);
  };

/**
 * Category isolation (AUTH-10): only a service provider whose category (read from the API) is in the list may enter.
 * Client-side only, like the other guards.
 */
export const categoryGuard =
  (slugs: ServiceCategorySlug[]): CanActivateFn =>
  async (_route, state) => {
    const auth = inject(AuthService);
    const authz = inject(AuthorizationService);
    const router = inject(Router);
    await auth.whenReady();
    if (!auth.isLoggedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
    if (auth.needsEmailVerification()) return router.createUrlTree(['/auth/verify-email']);
    if (await authz.hasCategory(slugs)) return true;
    return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/auth/forbidden']);
  };
