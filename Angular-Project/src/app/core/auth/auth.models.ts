import type { UserRecord } from '../data/user-company.models';

// Four account roles: customer, company, service_provider, admin. A guest is NOT a role (not signed in).
// NOTE: TASKS.md (SET-05) lists three roles; service_provider was added by Tareq and needs team approval.
export type UserRole = 'customer' | 'company' | 'service_provider' | 'admin';
/**
 * Account lifecycle: pending -> active | rejected, active <-> suspended (see account-lifecycle.ts for every allowed
 * move). Rejected is its own state and is never stored as suspended. 'needs_correction' is prepared in
 * account-lifecycle.ts but NOT part of this type until the team approves it.
 */
export type AccountStatus = 'pending' | 'active' | 'rejected' | 'suspended';

/**
 * Profile from the MockAPI `users` resource (linked by firebaseUid).
 * `status`: companies and service providers stay 'pending' until the admin approves them.
 */
export type AppUser = Pick<
  UserRecord,
  'id' | 'firebaseUid' | 'email' | 'name' | 'phone' | 'avatar' | 'role' | 'status' | 'statusReason' | 'companyId' | 'serviceCategoryId' | 'emailVerified'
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

/** Spaces, control characters and backslashes: browsers read some of them as a different address. */
function hasUnsafeChar(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 32 || (code >= 127 && code <= 159) || code === 92) return true;
  }
  return false;
}

/**
 * A returnUrl is followed only when it is an in-app path this account may use: no other site (//evil.com, /\evil.com),
 * no control characters or spaces, no auth page (that would loop), and a dashboard only when it is the account's own.
 * Everything else falls back to the role's home. Client-side only: the guards still check the real route.
 */
export function safeReturnUrl(role: UserRole, returnUrl?: string | null): string | null {
  if (typeof returnUrl !== 'string' || returnUrl.length === 0 || returnUrl.length > 2000) return null;
  if (!returnUrl.startsWith('/') || returnUrl.startsWith('//') || returnUrl.startsWith('/' + String.fromCharCode(92))) return null;
  if (hasUnsafeChar(returnUrl)) return null;
  const path = returnUrl.split(/[?#]/)[0].toLowerCase();
  if (path === '/auth' || path.startsWith('/auth/')) return null;
  // the cart, checkout and payment belong to customers: another role is not sent into a page that would refuse it
  if ((path === '/cart' || path.startsWith('/cart/')) && role !== 'customer') return null;
  if (path === '/dashboard' || path.startsWith('/dashboard/')) {
    const home = roleHome(role);
    if (home === '/' || (path !== home && !path.startsWith(home + '/'))) return null;
  }
  return returnUrl;
}

/**
 * Where to go after any successful sign in. A pending or rejected business goes to the approval page; otherwise a
 * safe returnUrl wins, then the role's home.
 */
export function landingUrl(profile: AppUser, returnUrl?: string | null): string {
  // 'suspended' only reaches here for a business whose company was suspended while its owner's account is active
  if (profile.status === 'pending' || profile.status === 'rejected' || profile.status === 'suspended') return '/auth/pending';
  return safeReturnUrl(profile.role, returnUrl) ?? roleHome(profile.role);
}

/** What the app keeps about the current sign in. No token, no password, no biometric data. */
export interface UserSession {
  userId: string;
  firebaseUid: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
}

/** Metadata about a biometric credential. The credential itself (key, descriptors) never leaves the device. */
export interface BiometricCredentialMetadata {
  method: 'face' | 'fingerprint';
  enrolledAt: string;
}
