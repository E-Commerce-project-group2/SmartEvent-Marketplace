// Four account roles: customer, company, service_provider, admin. A guest is NOT a role (not signed in).
// NOTE: TASKS.md (SET-05) lists three roles; service_provider was added by Tareq and needs team approval.
export type UserRole = 'customer' | 'company' | 'service_provider' | 'admin';
export type AccountStatus = 'pending' | 'active' | 'suspended';

/** Profile from the MockAPI `users` resource (linked by firebaseUid). Finalized in AUTH-02. */
export interface AppUser {
  uid: string; // Firebase uid (will be renamed firebaseUid in AUTH-02)
  email: string;
  role: UserRole;
  status: AccountStatus; // companies and service providers stay 'pending' until the admin approves them
}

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
