import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { buildAdminDecision, LifecycleError } from '../auth/account-lifecycle';
import type { AdminStatusDecision } from '../auth/account-lifecycle';
import { ApiError, MockApiService } from './mock-api.service';
import { NotificationService } from './notification.service';
import { USER_SELF_EDITABLE_FIELDS, isValidUserRecord, newUserDefaults } from './user-company.models';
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
    requesterId = this.requireSession(requesterId).id;
    if (!EMAIL_SHAPE.test(wanted)) throw new ApiError(400, 'Enter a valid email address.');
    const found = await this.findByEmail(wanted);
    if (!found || found.id === requesterId || found.status !== 'active') return null;
    return { id: found.id, name: found.name, avatar: found.avatar };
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
    this.requireSession(id); // you can only edit your own profile
    const allowed: readonly string[] = USER_SELF_EDITABLE_FIELDS;
    const forbidden = Object.keys(patch).filter((k) => !allowed.includes(k));
    if (forbidden.length) throw new ApiError(403, `These fields cannot be edited here: ${forbidden.join(', ')}.`);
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

  private assertAddresses(addresses: Address[]): void {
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
  ): Promise<{ record: UserRecord; decision: AdminStatusDecision }> {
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
    if (status === 'active' || status === 'suspended' || status === 'pending') void this.notifications.accountDecision(id, status, decision.reason); // ACC-06, never blocks the decision
    return { record, decision };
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
