import { Injectable, NgZone, inject, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import type { Auth, User } from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { ApiError } from '../data/mock-api.service';
import { CompanyService } from '../data/company.service';
import { UserService } from '../data/user.service';
import type { BusinessType, CompanyRecord, Governorate, UserRecord } from '../data/user-company.models';
import { biometricStore } from '../biometrics/biometric-store';
import type { LockRecord } from '../biometrics/biometric-store';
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
  'auth/requires-recent-login': 'Please sign in again to continue.',
  'auth/same-password': 'The new password must be different from the current one.',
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
  /** True once the stored session has been checked (stops the navbar flashing Login on reload). */
  readonly ready = signal(false);
  /** Set while this device holds a biometric-locked session (login page offers fingerprint / Face ID). */
  readonly lockedAccount = signal<LockRecord | null>(biometricStore.getLock());

  constructor() {
    void this.readyPromise.then(() => this.ready.set(true));
    if (!this.auth) {
      console.warn('Firebase is not configured: fill environment.firebase to enable login.');
      this.readyResolve();
      return;
    }
    onAuthStateChanged(this.auth, (u) => {
      if (this.registering) return; // register() sets the state when the profile exists
      const lock = biometricStore.getLock();
      if (lock) {
        if (u && u.uid === lock.firebaseUid) {
          // locked on this device: stay signed out in the app until a biometric check passes
          this.lockedAccount.set(lock);
          this.readyResolve();
          return;
        }
        biometricStore.clearLock(); // the Firebase session is gone, so the lock is meaningless
        this.lockedAccount.set(null);
      }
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
    biometricStore.clearLock();
    this.lockedAccount.set(null);
    if (this.auth) await signOut(this.auth).catch(() => undefined);
    this.firebaseUser.set(null);
    this.user.set(null);
  }

  /**
   * BIO-02/03: "lock" the app instead of signing out. The Firebase session stays on this device but the app
   * behaves as signed out until the user proves it is them with a fingerprint or face (see BiometricService).
   * This is a convenience lock for this browser, not extra server-side security.
   */
  lock(): void {
    const me = this.user();
    const fb = this.firebaseUser();
    if (!me || !fb) return;
    const record = { userId: me.id, firebaseUid: fb.uid, email: me.email, name: me.name, at: new Date().toISOString() };
    biometricStore.setLock(record);
    this.lockedAccount.set(record);
    this.firebaseUser.set(null);
    this.user.set(null);
  }

  /** Finishes a biometric sign in: loads the profile of the locked session. Call only after the biometric check passed. */
  async unlock(): Promise<AppUser> {
    const lock = biometricStore.getLock();
    const fb = this.auth?.currentUser;
    if (!lock || !fb || fb.uid !== lock.firebaseUid) {
      biometricStore.clearLock();
      this.lockedAccount.set(null);
      throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
    }
    biometricStore.clearLock();
    this.lockedAccount.set(null);
    const profile = await this.applyIdentity({ uid: fb.uid, email: fb.email });
    if (!profile) throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
    return profile;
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
    // the email was changed in Firebase (ACC-04): keep the profile in step
    const fbEmail = (identity.email ?? '').toLowerCase();
    if (record && fbEmail && record.email.toLowerCase() !== fbEmail) {
      record = await this.users.update(record.id, { email: fbEmail, emailVerified: true });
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
    biometricStore.clearLock(); // signing in with a password replaces any locked session
    this.lockedAccount.set(null);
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

  /**
   * Logout. When fingerprint or Face ID is turned on for this account on this device, the session is only
   * locked, so the next visit can use the biometric. Pass full = true to really sign out.
   */
  async signOut(full = false): Promise<void> {
    const me = this.user();
    if (!full && me) {
      const e = biometricStore.get(me.id);
      if (e.passkey || e.face) {
        this.lock();
        return;
      }
    }
    await this.dropSession();
  }

  /** ACC-04: checks the current password again, then sets the new one in Firebase. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (currentPassword === newPassword) throw new AuthFailure('auth/same-password', MESSAGES['auth/same-password']);
    try {
      await this.reauthenticate(currentPassword);
      await updatePassword(this.requireAuth().currentUser!, newPassword);
    } catch (err) {
      throw toFailure(err);
    }
  }

  /**
   * ACC-04: Firebase sends a confirmation link to the NEW address; the account email changes only after the
   * user clicks it, and the profile follows on the next sign in.
   */
  async requestEmailChange(currentPassword: string, newEmail: string): Promise<void> {
    const email = newEmail.trim().toLowerCase();
    try {
      await this.reauthenticate(currentPassword);
      if (await this.users.findByEmail(email)) throw new AuthFailure('auth/email-already-in-use', MESSAGES['auth/email-already-in-use']);
      await verifyBeforeUpdateEmail(this.requireAuth().currentUser!, email);
    } catch (err) {
      throw toFailure(err);
    }
  }

  private async reauthenticate(password: string): Promise<void> {
    const fb = this.requireAuth().currentUser;
    if (!fb?.email) throw new AuthFailure('auth/requires-recent-login', MESSAGES['auth/requires-recent-login']);
    await reauthenticateWithCredential(fb, EmailAuthProvider.credential(fb.email, password));
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await sendPasswordResetEmail(this.requireAuth(), email.trim());
    } catch (err) {
      throw toFailure(err);
    }
  }
}
