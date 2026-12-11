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
    try {
      if (await authz.hasCategory(slugs)) return true;
    } catch {
      // cannot confirm the category (e.g. the category API is unreachable) - fails closed, same as a confirmed mismatch
    }
    return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/auth/forbidden']);
  };

/**
 * The inverse of categoryGuard: for a route meant for every service-provider category EXCEPT the ones listed
 * (for example "Hire delivery", meant for a provider requesting a carrier, never the carrier itself). Denies ONLY
 * on a CONFIRMED excluded category - an unresolved category (null) is let through, the opposite direction from
 * categoryGuard's fail-closed rule. That asymmetry is deliberate: this guard is a navigation/UX gate, not the
 * security boundary - the real check is DeliveryCycleService.assertCanSupply(), which re-reads the company's
 * category live before the sensitive action (proposing a contract) and blocks a confirmed delivery provider there
 * regardless of this guard. Failing this guard closed on "unresolved" wrongly locks out every legitimate
 * non-delivery provider whose category resolution has any transient gap (a newly registered or pending account,
 * for instance) - worse than the UX-only risk of briefly showing the page to someone assertCanSupply() still blocks.
 * A role other than service_provider (an equipment company, through its own unrelated route) never reaches this
 * guard and is unaffected.
 */
export const categoryExcludedGuard =
  (slugs: ServiceCategorySlug[]): CanActivateFn =>
  async (_route, state) => {
    const auth = inject(AuthService);
    const authz = inject(AuthorizationService);
    const router = inject(Router);
    await auth.whenReady();
    await auth.revalidate();
    if (!auth.isLoggedIn()) return router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
    let ctx;
    try {
      ctx = await authz.context({ fresh: true });
    } catch {
      return true; // cannot confirm the category - treated the same as unresolved, see the note above
    }
    if (ctx.role === 'service_provider' && ctx.serviceCategorySlug !== null && slugs.includes(ctx.serviceCategorySlug)) {
      return router.createUrlTree([auth.isAwaitingApproval() ? '/auth/pending' : '/auth/forbidden']);
    }
    return true;
  };
