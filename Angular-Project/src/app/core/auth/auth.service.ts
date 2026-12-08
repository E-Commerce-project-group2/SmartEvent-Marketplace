import { Injectable, NgZone, inject, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import type { Auth, User } from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { ApiError } from '../data/mock-api.service';
import { CompanyService } from '../data/company.service';
import { UserService } from '../data/user.service';
import type { BusinessType, CompanyRecord, Governorate, UserRecord } from '../data/user-company.models';
import type { AppUser, UserRole } from './auth.models';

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

export interface RegisterInput {
  accountType: Exclude<UserRole, 'admin'>;
  name: string;
  email: string;
  /** Already normalised, '+9627XXXXXXXX'. */
  phone: string;
  password: string;
  /** Required for company and service_provider accounts. */
  company?: { name: string; businessTypes: BusinessType[]; governorate: Governorate; description?: string };
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'The email address is not valid.',
  'auth/missing-password': 'Please enter your password.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Password is too weak. Use at least 8 characters with letters and numbers.',
  'auth/too-many-requests': 'Too many attempts. Please try again later.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
};

function toFailure(err: unknown): AuthFailure {
  if (err instanceof AuthFailure) return err;
  if (err instanceof ApiError) {
    return new AuthFailure(err.status === 409 ? 'auth/email-already-in-use' : 'auth/profile-unavailable', err.message);
  }
  const code = (err as { code?: string })?.code ?? 'auth/unknown';
  return new AuthFailure(code, MESSAGES[code] ?? 'Something went wrong. Please try again.');
}

const toAppUser = (u: UserRecord): AppUser => ({
  id: u.id,
  firebaseUid: u.firebaseUid,
  email: u.email,
  name: u.name,
  phone: u.phone,
  avatar: u.avatar,
  role: u.role,
  status: u.status,
  statusReason: u.statusReason,
  companyId: u.companyId,
  emailVerified: u.emailVerified,
});

/**
 * Firebase Authentication ONLY for login and registration (no other Firebase product).
 * Role, status and profile live in the MockAPI `users` resource, linked by firebaseUid.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly zone = inject(NgZone);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  // null until the Firebase config is pasted into the environment files
  private readonly auth: Auth | null = environment.firebase.apiKey
    ? getAuth(getApps().length ? getApp() : initializeApp(environment.firebase))
    : null;
  private readyResolve!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => (this.readyResolve = resolve));
  /** While register() runs it creates the profile itself, so the auth listener must not. */
  private registering = false;
  /** One profile load per uid at a time (sign in fires the listener and signIn() together). */
  private inflight: { uid: string; promise: Promise<AppUser> } | null = null;

  /** Firebase identity (null when signed out). */
  readonly firebaseUser = signal<FirebaseIdentity | null>(null);
  /** App profile with role and status from `users` (null when signed out or not loaded). */
  readonly user = signal<AppUser | null>(null);

  constructor() {
    if (!this.auth) {
      console.warn('Firebase is not configured: fill environment.firebase to enable login.');
      this.readyResolve();
      return;
    }
    onAuthStateChanged(this.auth, (u) => {
      if (this.registering) return; // register() sets the state when the profile exists
      void this.zone.run(async () => {
        try {
          await this.applyIdentity(u ? { uid: u.uid, email: u.email } : null);
        } catch (err) {
          // suspended account or profile service down: stay signed out, the login page explains on the next try
          console.warn('Could not restore the session:', err instanceof Error ? err.message : err);
        } finally {
          this.readyResolve();
        }
      });
    });
  }

  /** Loads the profile for an identity and publishes both signals. Throws AuthFailure when sign in must be refused. */
  private async applyIdentity(identity: FirebaseIdentity | null): Promise<AppUser | null> {
    if (!identity) {
      this.firebaseUser.set(null);
      this.user.set(null);
      return null;
    }
    let profile: AppUser;
    try {
      profile = await this.loadProfile(identity);
    } catch (err) {
      await this.dropSession();
      throw toFailure(err);
    }
    if (profile.status === 'suspended') {
      await this.dropSession();
      const why = profile.statusReason ? ` Reason: ${profile.statusReason}` : '';
      throw new AuthFailure('auth/suspended', `This account has been suspended. Contact the administrator.${why}`);
    }
    this.firebaseUser.set(identity);
    this.user.set(profile);
    return profile;
  }

  private async dropSession(): Promise<void> {
    if (this.auth) await signOut(this.auth).catch(() => undefined);
    this.firebaseUser.set(null);
    this.user.set(null);
  }

  private loadProfile(identity: FirebaseIdentity): Promise<AppUser> {
    if (this.inflight?.uid === identity.uid) return this.inflight.promise;
    const promise = this.resolveProfile(identity).finally(() => {
      if (this.inflight?.promise === promise) this.inflight = null;
    });
    this.inflight = { uid: identity.uid, promise };
    return promise;
  }

  /** Finds the profile by firebaseUid; recovers a missing one by email, then as a new customer (AUTH-03). */
  private async resolveProfile(identity: FirebaseIdentity): Promise<AppUser> {
    let record = await this.users.findByFirebaseUid(identity.uid);
    if (!record && identity.email) {
      const byEmail = await this.users.findByEmail(identity.email);
      if (byEmail) record = await this.users.update(byEmail.id, { firebaseUid: identity.uid });
    }
    if (!record) {
      const email = (identity.email ?? '').toLowerCase();
      record = await this.users.create({
        firebaseUid: identity.uid,
        email,
        name: email.split('@')[0] || 'User',
        role: 'customer',
        status: 'active',
      });
    }
    return toAppUser(record);
  }

  /** Resolves after Firebase restored the session (needed by guards on page refresh). */
  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  isLoggedIn(): boolean {
    return this.user() !== null;
  }

  private requireAuth(): Auth {
    if (!this.auth) throw new AuthFailure('auth/not-configured', 'Login is not configured yet.');
    return this.auth;
  }

  hasRole(roles: UserRole[]): boolean {
    const u = this.user();
    return u !== null && u.status === 'active' && roles.includes(u.role);
  }

  /** True for a company or provider account that is not active yet (pending approval). */
  isAwaitingApproval(): boolean {
    const u = this.user();
    return u !== null && u.status === 'pending' && (u.role === 'company' || u.role === 'service_provider');
  }

  /**
   * Creates the Firebase account, the `users` profile and, for sellers, a pending `companies` record.
   * If any step fails everything created so far is removed again, so no half-made account is left behind.
   */
  async register(input: RegisterInput): Promise<AppUser> {
    const auth = this.requireAuth();
    const email = input.email.trim().toLowerCase();
    const isSeller = input.accountType !== 'customer';
    if (isSeller && !input.company) {
      throw new AuthFailure('auth/missing-company', 'Company details are required for this account type.');
    }
    this.registering = true;
    let fbUser: User | null = null;
    let userRecord: UserRecord | null = null;
    let company: CompanyRecord | null = null;
    try {
      if (await this.users.findByEmail(email)) throw new AuthFailure('auth/email-already-in-use', MESSAGES['auth/email-already-in-use']);
      fbUser = (await createUserWithEmailAndPassword(auth, email, input.password)).user;
      userRecord = await this.users.create({
        firebaseUid: fbUser.uid,
        email,
        name: input.name,
        phone: input.phone,
        role: input.accountType,
        status: isSeller ? 'pending' : 'active',
        emailVerified: false,
      });
      if (isSeller && input.company) {
        company = await this.companies.create({
          ownerUserId: userRecord.id,
          ownerFirebaseUid: fbUser.uid,
          name: input.company.name,
          businessTypes: input.company.businessTypes,
          governorate: input.company.governorate,
          description: input.company.description,
          contact: { email, phone: input.phone },
        });
        userRecord = await this.users.update(userRecord.id, { companyId: company.id });
      }
      await sendEmailVerification(fbUser).catch(() => undefined); // best effort: not blocking
      const profile = toAppUser(userRecord);
      this.firebaseUser.set({ uid: fbUser.uid, email: fbUser.email });
      this.user.set(profile);
      return profile;
    } catch (err) {
      await this.rollbackRegistration(fbUser, userRecord, company);
      throw toFailure(err);
    } finally {
      this.registering = false;
    }
  }

  private async rollbackRegistration(fbUser: User | null, user: UserRecord | null, company: CompanyRecord | null): Promise<void> {
    if (company) await this.companies.remove(company.id).catch(() => undefined);
    if (user) await this.users.remove(user.id).catch(() => undefined);
    if (fbUser) await deleteUser(fbUser).catch(() => undefined);
    await this.dropSession();
  }

  /** Signs in and returns the profile (role, status). Suspended accounts are refused and signed out again. */
  async signIn(email: string, password: string): Promise<AppUser> {
    const auth = this.requireAuth();
    let fbUser: User;
    try {
      fbUser = (await signInWithEmailAndPassword(auth, email.trim(), password)).user;
    } catch (err) {
      throw toFailure(err);
    }
    const profile = (await this.applyIdentity({ uid: fbUser.uid, email: fbUser.email })) as AppUser;
    // best effort bookkeeping, never blocks the login
    void this.users
      .update(profile.id, { lastLoginAt: new Date().toISOString(), emailVerified: fbUser.emailVerified })
      .catch(() => undefined);
    return profile;
  }

  /** Reloads the profile from `users` (e.g. after the admin approved the company). */
  async refreshProfile(): Promise<AppUser | null> {
    const current = this.user();
    if (!current) return null;
    const record = await this.users.getById(current.id);
    if (!record) return current;
    if (record.status === 'suspended') {
      await this.dropSession();
      return null;
    }
    const profile = toAppUser(record);
    this.user.set(profile);
    return profile;
  }

  async signOut(): Promise<void> {
    await this.dropSession();
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await sendPasswordResetEmail(this.requireAuth(), email.trim());
    } catch (err) {
      throw toFailure(err);
    }
  }
}
