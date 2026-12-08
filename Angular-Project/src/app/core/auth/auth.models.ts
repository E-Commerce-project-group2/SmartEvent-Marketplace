import type { UserRecord } from '../data/user-company.models';

// Four account roles: customer, company, service_provider, admin. A guest is NOT a role (not signed in).
// NOTE: TASKS.md (SET-05) lists three roles; service_provider was added by Tareq and needs team approval.
export type UserRole = 'customer' | 'company' | 'service_provider' | 'admin';
export type AccountStatus = 'pending' | 'active' | 'suspended';

/**
 * Profile from the MockAPI `users` resource (linked by firebaseUid).
 * `status`: companies and service providers stay 'pending' until the admin approves them.
 */
export type AppUser = Pick<
  UserRecord,
  'id' | 'firebaseUid' | 'email' | 'name' | 'phone' | 'avatar' | 'role' | 'status' | 'statusReason' | 'companyId' | 'emailVerified'
>;

export const ALL_ROLES: UserRole[] = ['customer', 'company', 'service_provider', 'admin'];
export const SELLER_ROLES: UserRole[] = ['company', 'service_provider'];

/** Where each role lands after login. */
export function roleHome(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/dashboard/admin';
    case 'company':
      return '/dashboard/company';
    case 'service_provider':
      return '/dashboard/service-provider';
    default:
      return '/';
  }
}

/**
 * Where to go after any successful sign in: pending sellers see their status page; otherwise an in-app
 * returnUrl wins (a guard sent the user here), then the role's home. Blocks open redirects like //evil.com.
 */
export function landingUrl(profile: AppUser, returnUrl?: string | null): string {
  if (profile.status === 'pending') return '/auth/pending';
  return returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith('/\\') ? returnUrl : roleHome(profile.role);
}
