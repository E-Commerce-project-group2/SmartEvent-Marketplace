/**
 * Shared authorization foundation (Phase 01): pure, framework-free rules so they can be unit-tested and reused
 * by guards, services and the Central AI context.
 *
 * IMPORTANT: everything here runs in the browser. It decides what the UI shows and what the app attempts, it is
 * NOT server-side security. MockAPI has no authentication, so anybody who knows its URL can read or change data
 * directly. See docs/AUTHORIZATION.md for the limits.
 */
import type { AccountStatus, UserRole } from './auth.models';

/** The eight Service Provider categories. These slugs are the agreed identifiers in the `categories` resource. */
export const SERVICE_CATEGORY_SLUGS = [
  'venue-space-booking',
  'food-catering',
  'event-planning',
  'decoration-design',
  'photography-media',
  'sound-lighting-technical',
  'transport-delivery-setup', // category 7: event setup and the transportation tied to it
  'delivery', // category 8: contracted order delivery and rental return logistics (CAT-03, owned by Abdallah)
] as const;
export type ServiceCategorySlug = (typeof SERVICE_CATEGORY_SLUGS)[number];

export const DELIVERY_CATEGORY_SLUG: ServiceCategorySlug = 'delivery';

/**
 * Category kinds that are service categories. Venue & Space Booking is kind 'venue' and Food & Catering is kind 'catering'
 * (categories.kind, core/models/category.model.ts); every other service category is kind 'service'. Only 'product' is equipment.
 */
export const SERVICE_CATEGORY_KINDS = ['service', 'venue', 'catering'] as const;
export const isServiceCategoryKind = (kind: unknown): boolean => (SERVICE_CATEGORY_KINDS as readonly unknown[]).includes(kind);
export const isServiceCategorySlug = (value: unknown): value is ServiceCategorySlug =>
  typeof value === 'string' && (SERVICE_CATEGORY_SLUGS as readonly string[]).includes(value);

/** What an account may do. Roles map to permissions below; categories only add `category:*` scope. */
export type Permission =
  | 'catalog:browse'
  | 'account:manage-own'
  | 'event:manage-own'
  | 'order:place'
  | 'company:manage-own'
  | 'product:manage-own'
  | 'service:manage-own'
  | 'booking:manage-own'
  | 'delivery:manage-own'
  | 'admin:review-companies'
  | 'admin:manage-users'
  | 'admin:manage-catalog'
  | 'ai:use';

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  customer: ['catalog:browse', 'account:manage-own', 'event:manage-own', 'order:place', 'ai:use'],
  company: ['catalog:browse', 'account:manage-own', 'company:manage-own', 'product:manage-own', 'ai:use'],
  service_provider: ['catalog:browse', 'account:manage-own', 'company:manage-own', 'service:manage-own', 'booking:manage-own', 'ai:use'],
  admin: ['catalog:browse', 'account:manage-own', 'admin:review-companies', 'admin:manage-users', 'admin:manage-catalog', 'ai:use'],
};

/** Only an active account has permissions, and a seller must also have an approved company. */
export function effectivePermissions(
  role: UserRole,
  status: AccountStatus,
  companyApproved: boolean,
  categorySlug: ServiceCategorySlug | null,
): Permission[] {
  if (!ROLE_PERMISSIONS[role] || status !== 'active') return [];
  const isSeller = role === 'company' || role === 'service_provider';
  const perms = [...ROLE_PERMISSIONS[role]];
  if (isSeller && !companyApproved) return perms.filter((p) => p === 'catalog:browse' || p === 'account:manage-own');
  if (role === 'service_provider' && categorySlug === DELIVERY_CATEGORY_SLUG) perms.push('delivery:manage-own');
  return perms;
}

/**
 * Everything the app knows about who is signed in, built only from the profile the API returned for the Firebase
 * uid. It never contains a password, a Firebase token or biometric data.
 */
export interface AuthorizationContext {
  authenticated: boolean;
  userId: string | null;
  firebaseUid: string | null;
  role: UserRole | null;
  status: AccountStatus | null;
  emailVerified: boolean;
  companyId: string | null;
  companyApproved: boolean;
  serviceCategoryId: string | null;
  serviceCategorySlug: ServiceCategorySlug | null;
  permissions: Permission[];
}

export const ANONYMOUS_CONTEXT: AuthorizationContext = {
  authenticated: false,
  userId: null,
  firebaseUid: null,
  role: null,
  status: null,
  emailVerified: false,
  companyId: null,
  companyApproved: false,
  serviceCategoryId: null,
  serviceCategorySlug: null,
  permissions: [],
};

export const hasPermission = (ctx: AuthorizationContext, permission: Permission): boolean =>
  ctx.authenticated && ctx.permissions.includes(permission);

export const hasRole = (ctx: AuthorizationContext, roles: readonly UserRole[]): boolean =>
  ctx.authenticated && ctx.status === 'active' && ctx.role !== null && roles.includes(ctx.role);

/** Category-based access: only a service provider with a known category slug from the allowed list. */
export const hasCategory = (ctx: AuthorizationContext, slugs: readonly ServiceCategorySlug[]): boolean =>
  hasRole(ctx, ['service_provider']) && ctx.serviceCategorySlug !== null && slugs.includes(ctx.serviceCategorySlug);

/** Resource ownership: a seller may only touch the company their own trusted profile points to. */
export const ownsCompany = (ctx: AuthorizationContext, companyId: string | null | undefined): boolean =>
  ctx.authenticated && !!companyId && ctx.companyId === companyId && ctx.companyApproved;

export const ownsUser = (ctx: AuthorizationContext, userId: string | null | undefined): boolean =>
  ctx.authenticated && !!userId && ctx.userId === userId;

/** Capabilities and tools the Central AI may use for this user. The AI can propose, never decide. */
export interface AiPermissionContext {
  userId: string;
  role: UserRole;
  serviceCategorySlug: ServiceCategorySlug | null;
  accountStatus: AccountStatus;
  companyId: string | null;
  capabilities: Permission[];
  /** Always false: the AI cannot approve accounts, assign roles, change permissions or bypass authorization. */
  canMutateAccounts: false;
}

/** Permissions that only a human administrator may use; they are never handed to an AI model. */
const AI_FORBIDDEN: readonly Permission[] = ['admin:review-companies', 'admin:manage-users', 'admin:manage-catalog'];

/** Returns null when the account may not use the AI (signed out, not active, no permission). */
export function buildAiPermissionContext(ctx: AuthorizationContext): AiPermissionContext | null {
  if (!ctx.authenticated || ctx.status !== 'active' || !ctx.userId || !ctx.role) return null;
  if (!ctx.permissions.includes('ai:use')) return null;
  return {
    userId: ctx.userId,
    role: ctx.role,
    serviceCategorySlug: ctx.serviceCategorySlug,
    accountStatus: ctx.status,
    companyId: ctx.companyApproved ? ctx.companyId : null,
    capabilities: ctx.permissions.filter((p) => !AI_FORBIDDEN.includes(p)),
    canMutateAccounts: false,
  };
}
