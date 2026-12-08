import { Injectable, NgZone, inject, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { environment } from '../../../environments/environment';
import type { AppUser, UserRole } from './auth.models';
import { resolveDevProfile, saveDevProfile } from './dev-profiles';

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
}

/** Error with a Firebase code and a message that is safe to show to the user. */
export class AuthFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'The email address is not valid.',
  'auth/missing-password': 'Please enter your password.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Password is too weak. Use at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Please try again later.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
};

function toFailure(err: unknown): AuthFailure {
  const code = (err as { code?: string })?.code ?? 'auth/unknown';
  return new AuthFailure(code, MESSAGES[code] ?? 'Something went wrong. Please try again.');
}

/**
 * Firebase Authentication ONLY for login and registration (no other Firebase product).
 * Profile, role and status live in the MockAPI `users` resource and are linked in AUTH-03.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly zone = inject(NgZone);
  // null until the Firebase config is pasted into the environment files
  private readonly auth: Auth | null = environment.firebase.apiKey
    ? getAuth(getApps().length ? getApp() : initializeApp(environment.firebase))
    : null;
  private readyResolve!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => (this.readyResolve = resolve));

  /** Firebase identity (null when signed out). */
  readonly firebaseUser = signal<FirebaseIdentity | null>(null);
  /** App profile with role and status from `users`. Filled by AUTH-03. */
  readonly user = signal<AppUser | null>(null);

  constructor() {
    if (!this.auth) {
      console.warn('Firebase is not configured: fill environment.firebase to enable login.');
      this.readyResolve();
      return;
    }
    onAuthStateChanged(this.auth, (u) =>
      this.zone.run(() => {
        this.applyIdentity(u ? { uid: u.uid, email: u.email } : null);
        this.readyResolve();
      }),
    );
  }

  /** Sets the Firebase identity and its app profile (role, status). */
  private applyIdentity(identity: FirebaseIdentity | null): AppUser | null {
    this.firebaseUser.set(identity);
    if (!identity) {
      this.user.set(null);
      return null;
    }
    // TODO AUTH-03: load the profile from MockAPI `users` by firebaseUid instead of dev-profiles
    const profile: AppUser = { uid: identity.uid, email: identity.email ?? '', ...resolveDevProfile(identity.email) };
    this.user.set(profile);
    return profile;
  }

  /** Resolves after Firebase restored the session (needed by guards on page refresh). */
  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  isLoggedIn(): boolean {
    return this.firebaseUser() !== null;
  }

  private requireAuth(): Auth {
    if (!this.auth) throw new AuthFailure('auth/not-configured', 'Login is not configured yet.');
    return this.auth;
  }

  hasRole(roles: UserRole[]): boolean {
    const u = this.user();
    return u !== null && u.status === 'active' && roles.includes(u.role);
  }

  /** Creates the account with the chosen role (admins are never created from the register page). */
  async register(email: string, password: string, role: Exclude<UserRole, 'admin'> = 'customer'): Promise<AppUser> {
    try {
      const { user } = await createUserWithEmailAndPassword(this.requireAuth(), email, password);
      // TODO AUTH-05: create the `users` profile in MockAPI instead of the dev profile
      saveDevProfile(email, role);
      return this.applyIdentity({ uid: user.uid, email: user.email }) as AppUser;
    } catch (err) {
      throw toFailure(err);
    }
  }

  /** Signs in and returns the profile (role, status). Suspended accounts are signed out again. */
  async signIn(email: string, password: string): Promise<AppUser> {
    let profile: AppUser;
    try {
      const { user } = await signInWithEmailAndPassword(this.requireAuth(), email, password);
      profile = this.applyIdentity({ uid: user.uid, email: user.email }) as AppUser;
    } catch (err) {
      throw toFailure(err);
    }
    if (profile.status === 'suspended') {
      await this.signOut();
      throw new AuthFailure('auth/suspended', 'This account has been suspended. Contact the administrator.');
    }
    return profile;
  }

  async signOut(): Promise<void> {
    if (this.auth) await signOut(this.auth);
    this.applyIdentity(null);
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await sendPasswordResetEmail(this.requireAuth(), email);
    } catch (err) {
      throw toFailure(err);
    }
  }
}
