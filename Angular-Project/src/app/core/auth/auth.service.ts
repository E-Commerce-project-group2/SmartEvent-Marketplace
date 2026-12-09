import { Injectable, NgZone, inject, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAdditionalUserInfo,
  getAuth,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  unlink,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import type { Auth, User } from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { ApiError } from '../data/mock-api.service';
import { CompanyService } from '../data/company.service';
import { UserService } from '../data/user.service';
import { NotificationService } from '../data/notification.service';
import { CategoryService } from '../services/category.service';
import { businessTypesFor, registrationErrorCode, validateRegistration } from './registration.models';
import type { RegisterInput, RegistrationIssue } from './registration.models';
import type { Address, CompanyRecord, CompanyStatus, UserRecord } from '../data/user-company.models';
import { effectiveAccountStatus } from './account-lifecycle';
import { biometricStore } from './biometric-store';
import type { LockRecord } from './biometric-store';
import { isValidUserRecord } from '../data/user-company.models';
import type { AccountStatus, AppUser, UserRole } from './auth.models';

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
  /** Firebase's own verification flag. Needed before an existing profile may be linked to this account by email. */
  emailVerified: boolean;
}

/** Error with a Firebase code and a message that is safe to show to the user. */
export class AuthFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** Field-by-field problems when a registration request was refused (frontend validation). */
    readonly issues: RegistrationIssue[] = [],
  ) {
    super(message);
  }
}

export type { RegisterInput } from './registration.models';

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
  'auth/popup-closed-by-user': 'The passkey window was closed before it finished.',
  'auth/cancelled-popup-request': 'The passkey window was closed before it finished.',
  'auth/user-cancelled': 'Passkey sign-in was cancelled.',
  'auth/popup-blocked': 'Your browser blocked the passkey window. Allow pop-ups for this site and try again.',
  'auth/operation-not-allowed': 'The passkey provider is not enabled in Firebase.',
  'auth/unauthorized-domain': 'This web address is not authorised in Firebase.',
  'auth/credential-already-in-use': 'This passkey identity is already linked to another account.',
  'auth/account-exists-with-different-credential': 'Sign in with your password, then turn on this method in My Profile.',
  'auth/profile-invalid': 'This account is not set up correctly. Contact the administrator.',
  'auth/profile-unverified': 'Verify your email address first, then sign in again.',
  'auth/profile-conflict': 'This email already belongs to another SmartEvent account. Contact the administrator.',
  'auth/rejected': 'This account was not approved. Contact the administrator.',
  'auth/suspended': 'This account has been suspended. Contact the administrator.',
  'auth/company-missing': 'The company of this account could not be found. Contact the administrator.',
  'auth/invalid-account-type': 'This account type cannot be registered here.',
  'auth/invalid-category': 'Choose one valid service category.',
  'auth/invalid-registration': 'Please check the highlighted fields and try again.',
  'auth/registration-in-progress': 'Your registration is already being submitted. Please wait.',
  'auth/missing-company': 'Business details are required for this account type.',
  'auth/passkey-not-linked': 'This passkey is not linked to a SmartEvent account. Sign in with your password and turn it on first.',
};

function toFailure(err: unknown): AuthFailure {
  if (err instanceof AuthFailure) return err;
  if (err instanceof ApiError) {
    return new AuthFailure(err.status === 409 ? 'auth/email-already-in-use' : 'auth/profile-unavailable', err.message);
  }
  const code = (err as { code?: string })?.code ?? 'auth/unknown';
  return new AuthFailure(code, MESSAGES[code] ?? 'Something went wrong. Please try again.');
}

/** A signed-in account is re-checked against the API at most this often. */
const REVALIDATE_MS = 60_000;
/** Without a successful check this recent, an administrator or business route is refused (the API may be down). */
const VERIFIED_FOR_MS = 5 * 60_000;

/** A profile with the status of the company it owns (sellers only). */
interface LoadedProfile {
  profile: AppUser;
  companyStatus: CompanyStatus | null;
}

const isSeller = (role: UserRole): boolean => role === 'company' || role === 'service_provider';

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
  serviceCategoryId: u.serviceCategoryId ?? null,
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
  private readonly categories = inject(CategoryService);
  private readonly notifications = inject(NotificationService);
  // null until the Firebase config is pasted into the environment files
  private readonly auth: Auth | null = environment.firebase.apiKey
    ? getAuth(getApps().length ? getApp() : initializeApp(environment.firebase))
    : null;
  private readyResolve!: () => void;
  private readonly readyPromise = new Promise<void>((resolve) => (this.readyResolve = resolve));
  /** While register() runs it creates the profile itself, so the auth listener must not. */
  private registering = false;
  /** While a provider popup runs, signInWithProvider() decides whether the account is acceptable. */
  private federating = false;
  /** One profile load per uid at a time (sign in fires the listener and signIn() together). */
  private inflight: { uid: string; promise: Promise<LoadedProfile> } | null = null;

  /** Firebase identity (null when signed out). */
  readonly firebaseUser = signal<FirebaseIdentity | null>(null);
  /** App profile with role and status from `users` (null when signed out or not loaded). */
  readonly user = signal<AppUser | null>(null);
  /** True once the stored session has been checked (stops the navbar flashing Login on reload). */
  readonly ready = signal(false);
  /** Set while this device holds a biometric-locked session (login page offers fingerprint / Face ID). */
  readonly lockedAccount = signal<LockRecord | null>(biometricStore.getLock());
  /** Why the saved session could not be restored or was ended by a status change (the login page shows it). */
  readonly sessionNotice = signal('');
  /** Status of the signed-in seller's company, read from the API with the profile (null for customers and admins). */
  readonly companyStatus = signal<CompanyStatus | null>(null);
  private lastChecked = 0;
  /** When the API last confirmed this account. Without a recent confirmation sensitive routes stay closed. */
  private lastVerified = 0;
  /** When the password was last typed on this page load (sign in, register, confirm). Biometric changes need it. */
  private passwordAt = 0;
  private revalidating: Promise<void> | null = null;
  /** Sign-in providers linked to the signed-in Firebase UID ('password', 'oidc.…'). */
  readonly linkedProviders = signal<string[]>([]);

  constructor() {
    void this.readyPromise.then(() => this.ready.set(true));
    if (!this.auth) {
      console.warn('Firebase is not configured: fill environment.firebase to enable login.');
      this.readyResolve();
      return;
    }
    onAuthStateChanged(this.auth, (u) => {
      if (this.registering || this.federating) return; // those methods set the state themselves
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
          await this.applyIdentity(u ? { uid: u.uid, email: u.email, emailVerified: u.emailVerified } : null);
        } catch (err) {
          // suspended account or profile service down: stay signed out, the login page explains on the next try
          console.warn('Could not restore the session:', err instanceof Error ? err.message : err);
          this.sessionNotice.set(err instanceof AuthFailure ? err.message : 'We could not restore your session. Please sign in again.');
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
      this.companyStatus.set(null);
      this.user.set(null);
      return null;
    }
    // Every SmartEvent account is created with a password. A provider-only Firebase user was never registered
    // here, so it must not get a profile (or be matched to someone else's by email).
    const current = this.auth?.currentUser;
    if (current && !current.providerData.some((p) => p.providerId === 'password')) {
      await this.dropSession();
      throw toFailure({ code: 'auth/passkey-not-linked' });
    }
    let profile: AppUser;
    let companyStatus: CompanyStatus | null;
    try {
      ({ profile, companyStatus } = await this.loadProfile(identity));
    } catch (err) {
      await this.dropSession();
      throw toFailure(err);
    }
    if (profile.status === 'suspended') {
      await this.dropSession();
      const why = profile.statusReason ? ` Reason: ${profile.statusReason}` : '';
      throw new AuthFailure('auth/suspended', `This account has been suspended. Contact the administrator.${why}`);
    }
    // A rejected seller may sign in to read the decision on the status page (no permissions). A rejected customer may not.
    if (profile.status === 'rejected' && !isSeller(profile.role)) {
      await this.dropSession();
      const why = profile.statusReason ? ` Reason: ${profile.statusReason}` : '';
      throw new AuthFailure('auth/rejected', `${MESSAGES['auth/rejected']}${why}`);
    }
    this.syncProviders();
    this.firebaseUser.set(identity);
    this.companyStatus.set(companyStatus);
    this.user.set(profile);
    this.sessionNotice.set('');
    this.lastChecked = this.lastVerified = Date.now();
    return profile;
  }

  /** A profile whose role or company link is wrong never becomes a session (the API is not trusted blindly). */
  private async assertUsableProfile(record: UserRecord): Promise<CompanyStatus | null> {
    if (!isValidUserRecord(record)) throw new AuthFailure('auth/profile-invalid', MESSAGES['auth/profile-invalid']);
    if (record.role === 'company' || record.role === 'service_provider') {
      const company = record.companyId ? await this.companies.getById(record.companyId) : null;
      if (!company || company.ownerUserId !== record.id) throw new AuthFailure('auth/company-missing', MESSAGES['auth/company-missing']);
      return company.status;
    }
    return null;
  }

  private syncProviders(): void {
    this.linkedProviders.set(this.auth?.currentUser?.providerData.map((p) => p.providerId) ?? []);
  }

  private async dropSession(): Promise<void> {
    biometricStore.clearLock();
    this.lockedAccount.set(null);
    if (this.auth) await signOut(this.auth).catch(() => undefined);
    this.firebaseUser.set(null);
    this.companyStatus.set(null);
    this.user.set(null);
    this.passwordAt = 0;
  }

  /** 'prompt=login': the provider must verify the user again, never reuse a session it still has in this browser. */
  private passkeyProvider(providerId: string): OAuthProvider {
    const provider = new OAuthProvider(providerId);
    provider.setCustomParameters({ prompt: 'login' });
    return provider;
  }

  /** Links an external passkey provider (OpenID Connect) to the signed-in Firebase UID. */
  async linkProvider(providerId: string): Promise<void> {
    const me = this.requireAuth().currentUser;
    if (!me) throw new AuthFailure('auth/requires-recent-login', MESSAGES['auth/requires-recent-login']);
    try {
      await linkWithPopup(me, this.passkeyProvider(providerId));
    } catch (err) {
      throw toFailure(err);
    } finally {
      this.syncProviders();
    }
  }

  async unlinkProvider(providerId: string): Promise<void> {
    const me = this.requireAuth().currentUser;
    if (!me) throw new AuthFailure('auth/requires-recent-login', MESSAGES['auth/requires-recent-login']);
    try {
      await unlink(me, providerId);
    } catch (err) {
      throw toFailure(err);
    } finally {
      this.syncProviders();
    }
  }

  /**
   * Password-free sign in: the external provider verifies the passkey and Firebase verifies the provider's token,
   * so this is a real Firebase session. Only works for an identity that was linked from a SmartEvent account.
   */
  async signInWithProvider(providerId: string): Promise<AppUser> {
    const auth = this.requireAuth();
    this.federating = true;
    try {
      const result = await signInWithPopup(auth, this.passkeyProvider(providerId));
      if (getAdditionalUserInfo(result)?.isNewUser) {
        await deleteUser(result.user).catch(() => undefined);
        await this.dropSession();
        throw new AuthFailure('auth/passkey-not-linked', MESSAGES['auth/passkey-not-linked']);
      }
      biometricStore.clearLock();
      this.lockedAccount.set(null);
      const profile = (await this.applyIdentity({ uid: result.user.uid, email: result.user.email, emailVerified: result.user.emailVerified })) as AppUser;
      this.recordLogin(profile, result.user);
      return profile;
    } catch (err) {
      throw toFailure(err);
    } finally {
      this.federating = false;
    }
  }

  /** True when someone is signed in with a Firebase account whose email address is not verified yet. */
  needsEmailVerification(): boolean {
    const me = this.firebaseUser();
    return !!me && !me.emailVerified;
  }

  /** True while a freshly registered account on this device still has to finish the enrollment step. */
  needsEnrollment(): boolean {
    const me = this.firebaseUser();
    return !!me && biometricStore.pendingEnrollment() === me.uid;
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
    const record = { firebaseUid: fb.uid, email: me.email, name: me.name, at: new Date().toISOString() };
    biometricStore.setLock(record);
    this.lockedAccount.set(record);
    this.firebaseUser.set(null);
    this.companyStatus.set(null);
    this.user.set(null);
    this.passwordAt = 0;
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
    try {
      await fb.getIdToken(true); // Firebase must still accept this session (not disabled or revoked)
    } catch (err) {
      if ((err as { code?: string })?.code === 'auth/network-request-failed') throw toFailure(err);
      await this.dropSession();
      throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
    }
    biometricStore.clearLock();
    this.lockedAccount.set(null);
    const profile = await this.applyIdentity({ uid: fb.uid, email: fb.email, emailVerified: fb.emailVerified });
    if (!profile) throw new AuthFailure('auth/session-expired', 'Your session expired. Please sign in with your password.');
    return profile;
  }

  private loadProfile(identity: FirebaseIdentity): Promise<LoadedProfile> {
    if (this.inflight?.uid === identity.uid) return this.inflight.promise;
    const promise = this.resolveProfile(identity).finally(() => {
      if (this.inflight?.promise === promise) this.inflight = null;
    });
    this.inflight = { uid: identity.uid, promise };
    return promise;
  }

  /** Finds the profile by firebaseUid; recovers a missing one by email, then as a new customer (AUTH-03). */
  private async resolveProfile(identity: FirebaseIdentity): Promise<LoadedProfile> {
    let record = await this.users.findByFirebaseUid(identity.uid);
    if (!record && identity.email) {
      // A profile with this email exists but is linked to a DIFFERENT Firebase login (or none we can trust). Matching
      // email alone must never hand a profile, its role or its company to a new login, so this fails safely.
      // Re-linking needs a trusted check we do not have (an administrator or a server): docs/AUTHORIZATION.md.
      if (await this.users.findByEmail(identity.email)) throw new AuthFailure('auth/profile-conflict', MESSAGES['auth/profile-conflict']);
    }
    // the email was changed in Firebase (ACC-04): keep the profile in step, but only for a verified email nobody else uses
    const fbEmail = (identity.email ?? '').toLowerCase();
    if (record && fbEmail && identity.emailVerified && record.email.toLowerCase() !== fbEmail) {
      const taken = await this.users.findByEmail(fbEmail);
      if (taken && taken.id !== record.id) throw new AuthFailure('auth/profile-conflict', MESSAGES['auth/profile-conflict']);
      record = await this.users.update(record.id, { email: fbEmail, emailVerified: true });
    }
    if (!record) {
      // An orphan Firebase account (no profile) is recovered as a plain customer only, and only after the email is verified.
      if (!identity.emailVerified) throw new AuthFailure('auth/profile-unverified', MESSAGES['auth/profile-unverified']);
      const email = (identity.email ?? '').toLowerCase();
      record = await this.users.create({
        firebaseUid: identity.uid,
        email,
        name: email.split('@')[0] || 'User',
        role: 'customer',
        status: 'active',
      });
    }
    const companyStatus = await this.assertUsableProfile(record);
    return { profile: toAppUser(record), companyStatus };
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
    return u !== null && this.effectiveStatus() === 'active' && roles.includes(u.role);
  }

  /**
   * The status that counts for access: the person's, and for a seller also the company's, the most restrictive of the
   * two. A suspended or rejected company has no access even though its owner's account is still active. Null when
   * signed out. Client-side only: it decides what the app shows and allows, not what the API would accept.
   */
  effectiveStatus(): AccountStatus | null {
    const u = this.user();
    return u ? effectiveAccountStatus(u.role, u.status, isSeller(u.role) ? this.companyStatus() : null) : null;
  }

  /** False when the API has not confirmed this account recently (it was unreachable): sensitive routes stay closed. */
  verifiedRecently(): boolean {
    return Date.now() - this.lastVerified < VERIFIED_FOR_MS;
  }

  /** True for a company or provider account without access yet: pending approval, or rejected (the status page explains). */
  isAwaitingApproval(): boolean {
    const status = this.effectiveStatus();
    const u = this.user();
    return u !== null && isSeller(u.role) && (status === 'pending' || status === 'rejected' || status === 'suspended');
  }

  isRejected(): boolean {
    return this.effectiveStatus() === 'rejected';
  }

  /**
   * Creates the Firebase account, the `users` profile and, for business accounts, a pending `companies` record.
   * The request is validated in full first (the wizard already checked each step: this is the authoritative copy).
   * If any step fails everything created so far is removed again, so no half-made account is left behind, and the
   * caller gets an error instead of a success. Only one registration can run at a time.
   */
  async register(input: RegisterInput): Promise<AppUser> {
    if (this.registering) throw new AuthFailure('auth/registration-in-progress', MESSAGES['auth/registration-in-progress']);
    const auth = this.requireAuth();
    this.registering = true;
    let fbUser: User | null = null;
    let userRecord: UserRecord | null = null;
    let company: CompanyRecord | null = null;
    try {
      // 1. validate everything against the shared category catalog. A failure creates nothing anywhere.
      const catalog = { categories: input.accountType === 'customer' ? [] : await this.categories.list() };
      const issues = validateRegistration(input, catalog);
      if (issues.length) throw new AuthFailure(registrationErrorCode(issues), issues[0]!.message, issues);

      const email = input.email.trim().toLowerCase();
      const isSeller = input.accountType !== 'customer';
      const biz = input.company;
      const slug = biz?.serviceCategoryId ? catalog.categories.find((c) => c.id === biz.serviceCategoryId)?.slug : undefined;

      // 2. never link or overwrite: an email that already has a profile is refused before Firebase is touched
      if (await this.users.findByEmail(email)) throw new AuthFailure('auth/email-already-in-use', MESSAGES['auth/email-already-in-use']);
      fbUser = (await createUserWithEmailAndPassword(auth, email, input.password)).user;
      const name = input.name.trim();
      const addresses: Address[] | undefined = input.address
        ? [{ id: 'addr-1', label: 'Home', recipientName: name, phone: input.phone, line1: input.address.line1.trim(), line2: '', city: input.address.city.trim(), governorate: input.address.governorate, postalCode: '', country: 'Jordan', notes: '', isDefault: true }]
        : undefined;
      // 3. role, status and category are decided HERE from the validated account type, never taken from the request
      userRecord = await this.users.create({
        firebaseUid: fbUser.uid,
        email,
        name,
        phone: input.phone,
        role: input.accountType,
        status: isSeller ? 'pending' : 'active',
        emailVerified: false,
        serviceCategoryId: input.accountType === 'service_provider' ? biz?.serviceCategoryId ?? null : null,
        ...(input.avatar && { avatar: input.avatar }),
        ...(addresses && { addresses }),
      });
      if (isSeller && biz) {
        const isProvider = input.accountType === 'service_provider';
        company = await this.companies.create({
          ownerUserId: userRecord.id,
          ownerFirebaseUid: fbUser.uid,
          name: biz.name,
          businessTypes: businessTypesFor(input.accountType, isProvider ? (slug as never) : null),
          governorate: biz.governorate,
          city: biz.city,
          addressLine: biz.address,
          description: biz.description,
          logo: biz.logo,
          cover: biz.cover,
          contact: { email: biz.email.trim().toLowerCase(), phone: biz.phone },
          companyType: isProvider ? 'service_provider' : 'equipment_company',
          serviceCategoryId: isProvider ? biz.serviceCategoryId ?? null : null,
          equipmentActivity: isProvider ? null : biz.equipmentActivity ?? null,
          ...(isProvider
            ? { serviceAreas: biz.coveredLocations, serviceScope: biz.serviceScope, categoryProfile: biz.categoryAnswers as Record<string, string | number | string[]> }
            : { specializationCategoryIds: biz.specializationCategoryIds }),
        });
        userRecord = await this.users.update(userRecord.id, { companyId: company.id });
      }
      await sendEmailVerification(fbUser).catch(() => undefined); // best effort: the verification page can send it again
      const profile = toAppUser(userRecord);
      biometricStore.clearLock(); // the new account replaced any locked session
      this.lockedAccount.set(null);
      biometricStore.requireEnrollment(fbUser.uid);
      this.passwordAt = Date.now(); // the password was just typed
      this.syncProviders();
      this.firebaseUser.set({ uid: fbUser.uid, email: fbUser.email, emailVerified: fbUser.emailVerified });
      this.user.set(profile);
      if (company) this.announceApplication(company, profile);
      return profile;
    } catch (err) {
      await this.rollbackRegistration(fbUser, userRecord, company);
      throw toFailure(err);
    } finally {
      this.registering = false;
    }
  }

  /** Tells the admins a business applied. Best effort: a missing notification never undoes a finished registration. */
  private announceApplication(company: CompanyRecord, owner: AppUser): void {
    const kind = company.companyType === 'service_provider' ? 'service provider' : 'equipment company';
    void Promise.resolve()
      .then(() =>
        this.notifications.notifyRole('admin', 'account_review', 'New business application', `${company.name} applied as a ${kind} and is waiting for approval.`, '/dashboard/admin/companies', { type: 'company', refId: company.id }),
      )
      .catch(() => undefined);
    void owner;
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
      throw toFailure(err); // a locked session stays locked after a wrong password
    }
    biometricStore.clearLock(); // the password was right: it replaces any locked session
    this.lockedAccount.set(null);
    this.passwordAt = Date.now();
    const profile = (await this.applyIdentity({ uid: fbUser.uid, email: fbUser.email, emailVerified: fbUser.emailVerified })) as AppUser;
    this.recordLogin(profile, fbUser);
    return profile;
  }

  /** Best effort bookkeeping, never blocks the login. */
  private recordLogin(profile: AppUser, fbUser: User): void {
    void this.users
      .update(profile.id, { lastLoginAt: new Date().toISOString(), emailVerified: fbUser.emailVerified })
      .catch(() => undefined);
  }

  /** Reloads the profile from `users` (e.g. after the admin approved the company). */
  async refreshProfile(): Promise<AppUser | null> {
    const current = this.user();
    if (!current) return null;
    const record = await this.users.getById(current.id);
    // the profile was deleted or now belongs to another login: this session is no longer valid
    if (!record || record.firebaseUid !== current.firebaseUid) {
      await this.dropSession();
      this.sessionNotice.set('Your session ended because this account changed. Please sign in again.');
      return null;
    }
    if (record.status === 'suspended' || (record.status === 'rejected' && !isSeller(record.role))) {
      await this.dropSession();
      this.sessionNotice.set(record.status === 'suspended' ? MESSAGES['auth/suspended'] : MESSAGES['auth/rejected']);
      return null;
    }
    let companyStatus: CompanyStatus | null = null;
    if (isSeller(record.role)) {
      const company = record.companyId ? await this.companies.getById(record.companyId) : null;
      if (!company || company.ownerUserId !== record.id) {
        await this.dropSession();
        this.sessionNotice.set(MESSAGES['auth/company-missing']);
        return null;
      }
      companyStatus = company.status; // a suspension or rejection of the business applies even though the person is active
    }
    const profile = toAppUser(record);
    this.companyStatus.set(companyStatus);
    this.user.set(profile);
    this.lastChecked = this.lastVerified = Date.now();
    return profile;
  }

  /**
   * Re-reads the account at most once a minute (guards call it), so a suspension, rejection or role change made by
   * the administrator reaches a session that is already open. A network or API problem keeps the session as it is.
   */
  revalidate(): Promise<void> {
    if (!this.user() || Date.now() - this.lastChecked < REVALIDATE_MS) return Promise.resolve();
    this.lastChecked = Date.now(); // a failing API is not asked again on every navigation
    this.revalidating ??= this.refreshProfile().then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      this.revalidating = null;
    });
    return this.revalidating;
  }

  /**
   * Logout. When Face ID or a fingerprint passkey is set up for this account on this device, the session is only
   * locked, so the next visit can use it. Pass full = true to really sign out.
   */
  async signOut(full = false): Promise<void> {
    const me = this.user();
    if (!full && me) {
      // only a device passkey can unlock a saved session; a saved face never can (it is not trusted to open an account)
      if (biometricStore.get(me.firebaseUid)) {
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
      this.passwordAt = Date.now();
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
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthFailure('auth/invalid-email', MESSAGES['auth/invalid-email']);
    if (email === this.user()?.email.toLowerCase()) throw new AuthFailure('auth/same-email', 'That is already your email address.');
    try {
      await this.reauthenticate(currentPassword);
      if (await this.users.findByEmail(email)) throw new AuthFailure('auth/email-already-in-use', MESSAGES['auth/email-already-in-use']);
      await verifyBeforeUpdateEmail(this.requireAuth().currentUser!, email);
    } catch (err) {
      throw toFailure(err);
    }
  }

  /** Re-reads the Firebase user and copies the verification state into the profile (separate from admin approval). */
  async refreshEmailVerification(): Promise<boolean> {
    const fb = this.requireAuth().currentUser;
    const me = this.user();
    if (!fb || !me) return false;
    try {
      await fb.reload();
      const id = this.firebaseUser();
      if (id && id.emailVerified !== fb.emailVerified) this.firebaseUser.set({ ...id, emailVerified: fb.emailVerified });
      if (fb.emailVerified !== me.emailVerified) {
        await this.users.update(me.id, { emailVerified: fb.emailVerified });
        this.user.set({ ...me, emailVerified: fb.emailVerified });
      }
      return fb.emailVerified;
    } catch (err) {
      throw toFailure(err);
    }
  }

  async resendVerificationEmail(): Promise<void> {
    const fb = this.requireAuth().currentUser;
    if (!fb) throw new AuthFailure('auth/requires-recent-login', MESSAGES['auth/requires-recent-login']);
    try {
      await sendEmailVerification(fb);
    } catch (err) {
      throw toFailure(err);
    }
  }

  /** Confirms the password again before a sensitive change. */
  async confirmPassword(password: string): Promise<void> {
    try {
      await this.reauthenticate(password);
      this.passwordAt = Date.now();
    } catch (err) {
      throw toFailure(err);
    }
  }

  /** True when the password was confirmed in the last 5 minutes: required before changing a biometric credential. */
  recentlyConfirmed(): boolean {
    return !!this.user() && Date.now() - this.passwordAt < 5 * 60_000;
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
      // Customer DFD 04: never reveal whether an email is registered.
      if ((err as { code?: string })?.code === 'auth/user-not-found') return;
      throw toFailure(err);
    }
  }
}
