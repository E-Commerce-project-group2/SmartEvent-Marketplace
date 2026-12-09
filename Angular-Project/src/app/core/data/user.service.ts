import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { buildAdminDecision, LifecycleError } from '../auth/account-lifecycle';
import type { AdminStatusDecision } from '../auth/account-lifecycle';
import { ApiError, MockApiService } from './mock-api.service';
import { NotificationService } from './notification.service';
import { USER_SELF_EDITABLE_FIELDS, isValidUserRecord, newUserDefaults } from './user-company.models';
import { GOVERNORATES } from './user-company.models';
import type { AccountStatus, Address, UserRecord, UserRole, UserSelfPatch } from './user-company.models';

export interface NewUserInput {
  firebaseUid: string;
  email: string;
  name: string;
  role: UserRole;
  status: AccountStatus;
  phone?: string;
  avatar?: string;
  /** Customer registration: the optional first address (exactly one default). */
  addresses?: Address[];
  emailVerified?: boolean;
  companyId?: string | null;
  /** Exactly one category id for a service provider; must be null for every other role. */
  serviceCategoryId?: string | null;
}

/** The only things an event owner learns about a person they look up: enough to send an invitation. */
export interface InvitationLookupResult {
  id: string;
  name: string;
  avatar: string;
}

export type UserPatch = Partial<Omit<UserRecord, 'id' | 'createdAt'>>;

const RESOURCE = 'users';
const normalizeEmail = (email: string): string => email.trim().toLowerCase();
const JO_PHONE = /^\+962 ?7\d{8}$/;
const MAX_ADDRESSES = 10;
/** At most this many invitation lookups per minute per signed-in account (stops guessing a list of emails). */
const LOOKUPS_PER_MINUTE = 10;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A response that is not a usable user record is an API failure, never a user. */
function trusted(row: unknown): UserRecord {
  if (!isValidUserRecord(row)) throw new ApiError(502, 'The server returned an invalid account record.');
  return row;
}

/** Data layer for the MockAPI `users` resource (AUTH-02). Pages and AuthService never call MockAPI directly. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly api = inject(MockApiService);
  private readonly notifications = inject(NotificationService);
  // AuthService needs UserService, so it is looked up when needed (not at construction) to avoid a cycle.
  private readonly injector = inject(Injector);

  /**
   * The signed-in account, from the Firebase session AuthService restored. Every "who is asking?" question is answered
   * here, never by an id the caller passes in. Client-side only: a real server must derive this from the Firebase token.
   */
  private session(): { id: string; firebaseUid: string } | null {
    const me = this.injector.get(AuthService).user();
    return me ? { id: me.id, firebaseUid: me.firebaseUid } : null;
  }

  /** The signed-in account. A caller-supplied id is only checked against it, never trusted. */
  requireSession(claimedId?: string): { id: string; firebaseUid: string } {
    const me = this.session();
    if (!me) throw new ApiError(401, 'Please sign in first.');
    if (claimedId !== undefined && claimedId !== me.id) throw new ApiError(403, 'The request does not match the signed-in account.');
    return me;
  }

  /** The signed-in account, re-read from the API: it must still be an active administrator linked to this Firebase uid. */
  async requireAdmin(claimedId?: string): Promise<UserRecord> {
    const me = this.requireSession(claimedId);
    const fresh = await this.getById(me.id);
    if (!fresh || fresh.role !== 'admin' || fresh.status !== 'active' || fresh.firebaseUid !== me.firebaseUid) {
      throw new ApiError(403, 'Only an active administrator can do this.');
    }
    return fresh;
  }

  list(): Promise<UserRecord[]> {
    return this.api.list<UserRecord>(RESOURCE);
  }

  async getById(id: string): Promise<UserRecord | null> {
    const row = await this.api.get<UserRecord>(RESOURCE, id);
    return row === null ? null : trusted(row);
  }

  /** Account status of one user, read fresh from the API (never from local state). */
  async getAccountStatus(id: string): Promise<AccountStatus | null> {
    return (await this.getById(id))?.status ?? null;
  }

  /** MockAPI filters match substrings, so the exact value is checked here. */
  async findByFirebaseUid(firebaseUid: string): Promise<UserRecord | null> {
    const rows = await this.api.list<UserRecord>(RESOURCE, { firebaseUid });
    const exact = rows.filter((u) => (u as Partial<UserRecord>)?.firebaseUid === firebaseUid);
    // two profiles for one login is a data fault: refusing is safer than picking one (which could be someone else's)
    if (exact.length > 1) throw new ApiError(409, 'More than one profile is linked to this login. Contact the administrator.');
    return exact[0] ? trusted(exact[0]) : null;
  }

  /** Exact, case-insensitive email lookup (also used to invite collaborators, ACC-05). */
  async findByEmail(email: string): Promise<UserRecord | null> {
    const wanted = normalizeEmail(email);
    const rows = await this.api.list<UserRecord>(RESOURCE, { email: wanted });
    const row = rows.find((u) => normalizeEmail(String((u as Partial<UserRecord>)?.email ?? '')) === wanted);
    return row ? trusted(row) : null;
  }

  /**
   * Authorized lookup for event invitations (ACC-05). Returns the minimum needed (id, name, avatar) and only for an
   * active account other than the requester. It never returns email, phone, role, company or status.
   */
  async lookupForInvitation(email: string, requesterId?: string): Promise<InvitationLookupResult | null> {
    const wanted = normalizeEmail(email);
    // The requester is the signed-in account. An id passed by the caller (older call sites) must match it.
    const me = this.requireSession(requesterId);
    if (!EMAIL_SHAPE.test(wanted)) throw new ApiError(400, 'Enter a valid email address.');
    this.takeLookupTurn(me.id);
    // the requester is re-read: only a confirmed, active customer may invite (a cached session is not enough)
    const requester = await this.getById(me.id);
    if (!requester || requester.firebaseUid !== me.firebaseUid || requester.status !== 'active' || requester.role !== 'customer') {
      throw new ApiError(403, 'Only an active customer account can invite people to an event.');
    }
    const found = await this.findByEmail(wanted);
    // one answer for "no such person", "yourself", "not a customer" and "not active": nothing else is revealed
    if (!found || found.id === requester.id || found.role !== 'customer' || found.status !== 'active') return null;
    return { id: found.id, name: found.name, avatar: found.avatar };
  }

  private readonly lookupTurns = new Map<string, number[]>();
  private takeLookupTurn(id: string): void {
    const now = Date.now();
    const recent = (this.lookupTurns.get(id) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= LOOKUPS_PER_MINUTE) throw new ApiError(429, 'Too many lookups. Wait a minute and try again.');
    this.lookupTurns.set(id, [...recent, now]);
  }

  /** Creates a complete record (MockAPI would fill any missing field with fake data). */
  async create(input: NewUserInput): Promise<UserRecord> {
    const email = normalizeEmail(input.email);
    // An administrator account is never created by the app: it is seeded by the team (docs/AUTHORIZATION.md).
    if (input.role === 'admin') throw new ApiError(403, 'Administrator accounts cannot be created here.');
    const category = input.serviceCategoryId ?? null;
    if ((input.role === 'service_provider') !== (category !== null)) {
      throw new ApiError(400, input.role === 'service_provider' ? 'A service provider needs exactly one service category.' : 'Only a service provider can have a service category.');
    }
    if (await this.findByEmail(email)) {
      throw new ApiError(409, 'An account with this email already exists.');
    }
    const now = new Date().toISOString();
    const body: Omit<UserRecord, 'id'> = {
      ...newUserDefaults(),
      createdAt: now,
      updatedAt: now,
      firebaseUid: input.firebaseUid,
      email,
      name: input.name.trim(),
      role: input.role,
      status: input.status,
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.avatar !== undefined && { avatar: input.avatar }),
      ...(input.addresses !== undefined && { addresses: this.checkedAddresses(input.addresses) }),
      ...(input.emailVerified !== undefined && { emailVerified: input.emailVerified }),
      ...(input.companyId !== undefined && { companyId: input.companyId }),
      serviceCategoryId: category,
    };
    return trusted(await this.api.create<UserRecord>(RESOURCE, body));
  }

  /**
   * Profile edit by the signed-in user. Only name, phone, avatar, preferences and addresses can change: a patch with
   * role, status, companyId, serviceCategoryId, email, firebaseUid or anything else is refused, not silently trimmed.
   */
  async updateProfile(id: string, patch: UserSelfPatch): Promise<UserRecord> {
    const me = this.requireSession(id); // you can only edit your own profile
    // fail closed: the account is re-read first, so a suspension is never bypassed by a cached session, and an API
    // outage stops the write (getById throws) instead of letting it through on stale permissions
    const fresh = await this.getById(me.id);
    if (!fresh || fresh.firebaseUid !== me.firebaseUid || (fresh.status !== 'active' && fresh.status !== 'pending')) {
      throw new ApiError(403, 'Your account could not be confirmed, so it cannot be changed now.');
    }
    const allowed: readonly string[] = USER_SELF_EDITABLE_FIELDS;
    const forbidden = Object.keys(patch).filter((k) => !allowed.includes(k));
    if (forbidden.length) throw new ApiError(403, `These fields cannot be edited here: ${forbidden.join(', ')}.`);
    this.assertPatch(patch);
    if (patch.addresses) this.assertAddresses(patch.addresses);
    return trusted(await this.update(id, patch));
  }

  /** Replaces the saved addresses: exactly one default when the list is not empty. */
  setAddresses(id: string, addresses: Address[]): Promise<UserRecord> {
    return this.updateProfile(id, { addresses });
  }

  private checkedAddresses(addresses: Address[]): Address[] {
    this.assertAddresses(addresses);
    return addresses;
  }

  /** The same limits as the form, enforced again here so no page can skip them. */
  private assertPatch(p: UserSelfPatch): void {
    const bad = (m: string): never => {
      throw new ApiError(400, m);
    };
    if (p.name !== undefined && (typeof p.name !== 'string' || p.name.trim().length < 2 || p.name.trim().length > 60)) bad('Enter a name of 2 to 60 characters.');
    if (p.phone !== undefined && p.phone !== '' && !JO_PHONE.test(String(p.phone))) bad('Enter a valid Jordanian mobile number.');
    if (p.avatar !== undefined && p.avatar !== '' && !/^https?:\/\/\S+$/.test(String(p.avatar))) bad('The photo link must start with http:// or https://.');
    if (p.preferences !== undefined) {
      const x = p.preferences;
      if (!x || !['en', 'ar'].includes(x.language) || x.currency !== 'JOD' || ![x.emailNotifications, x.smsNotifications, x.marketingEmails].every((b) => typeof b === 'boolean')) bad('The preferences are not valid.');
    }
  }

  private assertAddresses(addresses: Address[]): void {
    if (!Array.isArray(addresses) || addresses.length > MAX_ADDRESSES) throw new ApiError(400, `You can save up to ${MAX_ADDRESSES} addresses.`);
    const ids = new Set<string>();
    const text = (v: unknown, min: number, max: number): boolean => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
    for (const a of addresses) {
      if (!a || !text(a.id, 1, 60) || ids.has(a.id)) throw new ApiError(400, 'Each address needs its own id.');
      ids.add(a.id);
      if (!text(a.label, 1, 40) || !text(a.recipientName, 2, 60) || !text(a.line1, 3, 120) || !text(a.city, 1, 60)) throw new ApiError(400, 'An address needs a label, recipient name, street and city.');
      if (!GOVERNORATES.includes(a.governorate)) throw new ApiError(400, 'Choose a valid governorate.');
      if (!JO_PHONE.test(String(a.phone))) throw new ApiError(400, 'An address needs a valid Jordanian mobile number.');
      if (a.country !== 'Jordan' || (a.line2 ?? '').length > 120 || (a.notes ?? '').length > 200 || !/^\d{0,6}$/.test(a.postalCode ?? '')) throw new ApiError(400, 'The address has an invalid field.');
      if (typeof a.isDefault !== 'boolean') throw new ApiError(400, 'The address default flag is not valid.');
    }
    if (addresses.length && addresses.filter((a) => a.isDefault).length !== 1) {
      throw new ApiError(400, 'Exactly one address must be the default.');
    }
  }

  /** Internal write used by AuthService and the admin status flow. Pages edit a profile with updateProfile(). */
  update(id: string, patch: UserPatch): Promise<UserRecord> {
    return this.api.update<UserRecord>(RESOURCE, id, { ...patch, updatedAt: new Date().toISOString() });
  }

  /**
   * Admin decision on an account (ACC-01): activate, reject, suspend, reopen or reinstate. The administrator is the
   * signed-in account (adminUserId is only checked against it), the move must be allowed by the lifecycle, and
   * rejecting or suspending needs a reason. expectedVersion (the updatedAt the admin saw) refuses a stale screen.
   */
  async setStatus(id: string, status: AccountStatus, reason: string, adminUserId?: string, expectedVersion?: string): Promise<UserRecord> {
    return (await this.decide(id, status, reason, adminUserId, expectedVersion)).record;
  }

  /** Same as setStatus, and also returns the decision contract (actor, reason, time, version, previous/new status). */
  async decide(
    id: string,
    status: AccountStatus,
    reason: string,
    adminUserId?: string,
    expectedVersion?: string,
  ): Promise<{ record: UserRecord; decision: AdminStatusDecision; notified: boolean }> {
    const admin = await this.requireAdmin(adminUserId);
    if (admin.id === id) throw new ApiError(403, 'You cannot change the status of your own account.');
    const current = await this.getById(id);
    if (!current) throw new ApiError(404, 'Account not found.');
    if (current.role === 'admin') throw new ApiError(403, 'An administrator account cannot be changed here.');
    const decision = this.buildDecision(current, status, reason, admin.id, expectedVersion);
    const record = trusted(
      await this.update(id, {
        status,
        statusReason: status === 'rejected' || status === 'suspended' ? decision.reason : '',
        statusChangedAt: decision.decidedAt,
        statusChangedBy: admin.id,
      }),
    );
    // ACC-06: told after the decision is stored; a failed notification is reported (`notified: false`) and never undoes it.
    // Rejection has no notification type in the shared contract, so nothing is sent (and `notified` stays false).
    let notified = false;
    try {
      if (decision.previousStatus === 'suspended' && status === 'active') {
        notified = await this.notifications.notifyUser(id, 'account_reactivated', 'Account reinstated', 'Your account was reinstated and is active again.', '/', { type: 'user', refId: id });
      } else if (status === 'active' || status === 'suspended' || status === 'pending') {
        notified = await this.notifications.accountDecision(id, status, decision.reason);
      }
    } catch {
      notified = false;
    }
    return { record, decision, notified };
  }

  private buildDecision(current: UserRecord, status: AccountStatus, reason: string, actorUserId: string, expectedVersion?: string): AdminStatusDecision {
    try {
      return buildAdminDecision({
        subject: 'user', subjectId: current.id, actorUserId, previousStatus: current.status, newStatus: status,
        reason, recordVersion: current.updatedAt, expectedVersion,
      });
    } catch (e) {
      if (e instanceof LifecycleError) throw new ApiError(e.status, e.message);
      throw e;
    }
  }

  remove(id: string): Promise<void> {
    return this.api.remove(RESOURCE, id);
  }
}
