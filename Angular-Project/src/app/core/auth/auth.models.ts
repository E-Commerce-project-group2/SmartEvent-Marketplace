export type UserRole = 'customer' | 'company' | 'provider' | 'admin';
export type AccountStatus = 'pending' | 'active' | 'suspended';

export interface AppUser {
  uid: string;
  email: string;
  role: UserRole;
  status: AccountStatus; // company/provider stay 'pending' until admin approval
}

export const ALL_ROLES: UserRole[] = ['customer', 'company', 'provider', 'admin'];
export const SELLER_ROLES: UserRole[] = ['company', 'provider'];
