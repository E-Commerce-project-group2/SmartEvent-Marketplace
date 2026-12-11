import { Injectable, effect, inject, signal } from '@angular/core';
import { CompanyService } from '../data/company.service';
import { ApiError } from '../data/mock-api.service';
import { UserService } from '../data/user.service';
import { CategoryService } from '../services/category.service';
import { AuthService } from './auth.service';
import { effectiveAccountStatus } from './account-lifecycle';
import { ANONYMOUS_CONTEXT, DELIVERY_CATEGORY_SLUG, buildAiPermissionContext, effectivePermissions, hasCategory, hasPermission, hasRole, isServiceCategoryKind, isServiceCategorySlug, ownsCompany } from './authorization.models';
import type { AiPermissionContext, AuthorizationContext, Permission, ServiceCategorySlug } from './authorization.models';
import type { UserRole } from './auth.models';

/**
 * One place that answers "who is this and what may they do?". It starts from the profile AuthService loaded from
 * the API for the Firebase uid, then re-reads the company and category from the API. A role, company id or category
 * found in localStorage, a URL or a request is never used.
 *
 * Client-side only: it shapes the UI and the AI context. It is not server-side security.
 */
@Injectable({ providedIn: 'root' })
export class AuthorizationService {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);

  /**
   * One shared resolution of "is the signed-in service provider a Delivery-category company", so the dashboard
   * shell, sidebar and dashboard home all agree and only one set of API calls runs - never a per-component race
   * where one part of the page already knows the category and another still shows its stale, pre-resolution default.
   * null until resolved (or for a non-service-provider): every reader must treat null as "not yet known", not "no" -
   * see sidebarLinkVisible (layouts/sidebar/sidebar-links.ts) and DashboardLayoutComponent for the fail-safe use.
   */
  private readonly _isDeliveryProvider = signal<boolean | null>(null);
  readonly isDeliveryProvider = this._isDeliveryProvider.asReadonly();

  constructor() {
    effect(() => {
      const u = this.auth.user();
      this._isDeliveryProvider.set(null);
      if (u?.role !== 'service_provider') return;
      void this.context({ fresh: true }).then((ctx) => {
        if (this.auth.user()?.id === u.id) this._isDeliveryProvider.set(ctx.serviceCategorySlug === DELIVERY_CATEGORY_SLUG);
      });
    }, { allowSignalWrites: true });
  }

  /**
   * Resolves the full context. Signed out, or an account that is not active, gets no permissions.
   * { fresh: true } re-reads the account from the API instead of trusting the profile cached at sign in, so a change an
   * administrator made a moment ago (suspension, role) applies. Use it before anything sensitive. If the API cannot
   * confirm the account, the answer is "nobody": it fails safe.
   */
  async context(options: { fresh?: boolean } = {}): Promise<AuthorizationContext> {
    await this.auth.whenReady();
    const cached = this.auth.user();
    if (!cached) return ANONYMOUS_CONTEXT;

    let user = cached;
    if (options.fresh) {
      try {
        const record = await this.users.getById(cached.id);
        if (!record || record.firebaseUid !== cached.firebaseUid) return ANONYMOUS_CONTEXT; // account gone or reassigned
        user = { ...cached, role: record.role, status: record.status, companyId: record.companyId, serviceCategoryId: record.serviceCategoryId ?? null, emailVerified: record.emailVerified };
      } catch {
        return ANONYMOUS_CONTEXT;
      }
    }

    const isSeller = user.role === 'company' || user.role === 'service_provider';
    let company = null;
    try {
      company = isSeller ? await this.companies.getForUser(user) : null;
    } catch {
      return ANONYMOUS_CONTEXT; // the company cannot be confirmed
    }
    // the most restrictive of the person and the business decides
    const status = effectiveAccountStatus(user.role, user.status, isSeller ? company?.status ?? null : null);
    const companyApproved = company?.status === 'approved' && user.status === 'active';
    const categoryId = user.role === 'service_provider' ? company?.serviceCategoryId ?? user.serviceCategoryId : null;
    const categorySlug = await this.slugOf(categoryId);

    return {
      authenticated: true,
      userId: user.id,
      firebaseUid: user.firebaseUid,
      role: user.role,
      status,
      emailVerified: user.emailVerified,
      companyId: company?.id ?? null,
      companyApproved,
      serviceCategoryId: categoryId,
      serviceCategorySlug: categorySlug,
      permissions: effectivePermissions(user.role, status, companyApproved, categorySlug),
    };
  }

  /**
   * A transient failure to read the categories list (a slow or unreachable shared API, not a confirmed "no category")
   * resolves to null, the same as having no category - it does not throw and take context() or hasCategory() down
   * with it. Those callers (and route guards built on them) already have their own rule for what an unresolved
   * category means; this is what makes that rule reachable instead of an uncaught rejection.
   */
  private async slugOf(categoryId: string | null): Promise<ServiceCategorySlug | null> {
    if (!categoryId) return null;
    try {
      const row = (await this.categories.list()).find((c) => c.id === categoryId && isServiceCategoryKind(c.kind) && c.isActive);
      return row && isServiceCategorySlug(row.slug) ? row.slug : null;
    } catch {
      return null;
    }
  }

  async can(permission: Permission): Promise<boolean> {
    return hasPermission(await this.context(), permission);
  }

  async hasRole(roles: readonly UserRole[]): Promise<boolean> {
    return hasRole(await this.context(), roles);
  }

  async hasCategory(slugs: readonly ServiceCategorySlug[]): Promise<boolean> {
    return hasCategory(await this.context(), slugs);
  }

  /**
   * For every sensitive or privileged WRITE: re-reads the account (and company) from the API and requires the permission.
   * Fails closed: signed out, unconfirmable (API down, record missing or reassigned) and not permitted all throw, so a
   * cached session or the grace period of the route guards can never authorize a write. Returns the verified context
   * (use its `companyId`, never one passed in by a caller). Browser-level only: see docs/ROLES-PERMISSIONS.md.
   */
  async requireFresh(permission: Permission): Promise<AuthorizationContext> {
    const ctx = await this.context({ fresh: true });
    if (!ctx.authenticated) throw new ApiError(403, 'Your account could not be confirmed, so this action is not available now.');
    if (!hasPermission(ctx, permission)) throw new ApiError(403, 'You do not have permission to do this.');
    return ctx;
  }

  /** Cross-company check: true only for the approved company this account owns. */
  async ownsCompany(companyId: string): Promise<boolean> {
    return ownsCompany(await this.context(), companyId);
  }

  /** The context handed to the Central AI, or null when this account may not use it. Contains no token or secret. */
  async aiContext(): Promise<AiPermissionContext | null> {
    return buildAiPermissionContext(await this.context({ fresh: true }));
  }
}
