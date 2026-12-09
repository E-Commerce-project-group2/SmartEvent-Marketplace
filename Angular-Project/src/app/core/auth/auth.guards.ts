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
  await auth.revalidate(); // a suspension or role change made since sign in takes effect here
  if (!auth.isLoggedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
  // the page that was asked for is kept through enrollment, so a new customer still ends up at checkout
  return auth.needsEnrollment() ? router.createUrlTree(['/auth/enroll'], { queryParams: { returnUrl: state.url } }) : true;
};

/** The enrollment page itself: signed in, but without the "finish enrollment" redirect. */
export const enrollGuard: CanActivateFn = async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  const returnUrl = route.queryParamMap?.get('returnUrl');
  return auth.isLoggedIn() ? true : router.createUrlTree(['/auth/login'], returnUrl ? { queryParams: { returnUrl } } : {});
};

export const roleGuard =
  (roles: UserRole[]): CanActivateFn =>
  async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.whenReady();
    await auth.revalidate();
    if (auth.needsEnrollment()) return router.createUrlTree(['/auth/enroll'], { queryParams: { returnUrl: state.url } });
    if (auth.hasRole(roles)) {
      // administrator and business routes need a recent confirmation from the API: if it is unreachable they stay closed
      return roles.every((r) => r === 'customer') || auth.verifiedRecently() ? true : router.createUrlTree(['/auth/forbidden']);
    }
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
    await auth.revalidate();
    if (!auth.isLoggedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
    if (await authz.hasCategory(slugs)) return true;
    return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/auth/forbidden']);
  };
