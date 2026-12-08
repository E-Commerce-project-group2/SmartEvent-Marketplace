import type { AppUser, UserRole } from './auth.models';

/**
 * TEMPORARY (until AUTH-02/AUTH-03): role and status per email.
 * Once the MockAPI `users` resource exists, AuthService reads the profile from there
 * by firebaseUid and this file is deleted. Accounts not listed here are customers.
 */
const DEV_PROFILES: Record<string, Pick<AppUser, 'role' | 'status'>> = {
  'admin@smartevent.test': { role: 'admin', status: 'active' },
  'customer1@smartevent.test': { role: 'customer', status: 'active' },
  'customer2@smartevent.test': { role: 'customer', status: 'active' },
  'customer3@smartevent.test': { role: 'customer', status: 'active' },
  'company1@smartevent.test': { role: 'company', status: 'active' },
  'company2@smartevent.test': { role: 'company', status: 'active' },
  'company3@smartevent.test': { role: 'company', status: 'pending' },
  'provider1@smartevent.test': { role: 'service_provider', status: 'active' },
  'provider2@smartevent.test': { role: 'service_provider', status: 'active' },
  'provider3@smartevent.test': { role: 'service_provider', status: 'pending' },
};

const STORAGE_KEY = 'smartevent.dev-profiles';

function loadSaved(): Record<string, Pick<AppUser, 'role' | 'status'>> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** Remembers the role chosen at registration (customers are active, companies and providers wait for approval). */
export function saveDevProfile(email: string, role: Exclude<UserRole, 'admin'>): Pick<AppUser, 'role' | 'status'> {
  const profile = { role, status: role === 'customer' ? 'active' : 'pending' } as Pick<AppUser, 'role' | 'status'>;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadSaved(), [email.toLowerCase()]: profile }));
  } catch {
    // storage unavailable: the account falls back to customer
  }
  return profile;
}

export function resolveDevProfile(email: string | null): Pick<AppUser, 'role' | 'status'> {
  const key = (email ?? '').toLowerCase();
  return DEV_PROFILES[key] ?? loadSaved()[key] ?? { role: 'customer', status: 'active' };
}
