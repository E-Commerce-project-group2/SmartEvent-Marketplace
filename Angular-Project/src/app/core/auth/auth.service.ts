import { Injectable, signal } from '@angular/core';
import type { AppUser, UserRole } from './auth.models';

/** Firebase Authentication only. Role is resolved client-side (no backend) - see README. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<AppUser | null>(null);

  isLoggedIn(): boolean {
    return this.user() !== null;
  }

  hasRole(roles: UserRole[]): boolean {
    const u = this.user();
    return u !== null && u.status === 'active' && roles.includes(u.role);
  }

  login(_email: string, _password: string): Promise<AppUser> {
    throw new Error('AuthService.login: not implemented');
  }
  register(_email: string, _password: string, _role: UserRole): Promise<AppUser> {
    throw new Error('AuthService.register: not implemented');
  }
  logout(): Promise<void> {
    throw new Error('AuthService.logout: not implemented');
  }
}
