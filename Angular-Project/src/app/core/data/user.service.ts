import { Injectable, inject } from '@angular/core';
import { ApiError, MockApiService } from './mock-api.service';
import { NotificationService } from './notification.service';
import { newUserDefaults } from './user-company.models';
import type { AccountStatus, UserRecord, UserRole } from './user-company.models';

export interface NewUserInput {
  firebaseUid: string;
  email: string;
  name: string;
  role: UserRole;
  status: AccountStatus;
  phone?: string;
  avatar?: string;
  emailVerified?: boolean;
  companyId?: string | null;
}

export type UserPatch = Partial<Omit<UserRecord, 'id' | 'createdAt'>>;

const RESOURCE = 'users';
const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Data layer for the MockAPI `users` resource (AUTH-02). Pages and AuthService never call MockAPI directly. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly api = inject(MockApiService);
  private readonly notifications = inject(NotificationService);

  list(): Promise<UserRecord[]> {
    return this.api.list<UserRecord>(RESOURCE);
  }

  getById(id: string): Promise<UserRecord | null> {
    return this.api.get<UserRecord>(RESOURCE, id);
  }

  /** MockAPI filters match substrings, so the exact value is checked here. */
  async findByFirebaseUid(firebaseUid: string): Promise<UserRecord | null> {
    const rows = await this.api.list<UserRecord>(RESOURCE, { firebaseUid });
    return rows.find((u) => u.firebaseUid === firebaseUid) ?? null;
  }

  /** Exact, case-insensitive email lookup (also used to invite collaborators, ACC-05). */
  async findByEmail(email: string): Promise<UserRecord | null> {
    const wanted = normalizeEmail(email);
    const rows = await this.api.list<UserRecord>(RESOURCE, { email: wanted });
    return rows.find((u) => normalizeEmail(u.email) === wanted) ?? null;
  }

  /** Creates a complete record (MockAPI would fill any missing field with fake data). */
  async create(input: NewUserInput): Promise<UserRecord> {
    const email = normalizeEmail(input.email);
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
      ...(input.emailVerified !== undefined && { emailVerified: input.emailVerified }),
      ...(input.companyId !== undefined && { companyId: input.companyId }),
    };
    return this.api.create<UserRecord>(RESOURCE, body);
  }

  update(id: string, patch: UserPatch): Promise<UserRecord> {
    return this.api.update<UserRecord>(RESOURCE, id, { ...patch, updatedAt: new Date().toISOString() });
  }

  /** Used by Manage Users (ACC-01): suspend with a reason, reactivate, or activate a pending account. */
  async setStatus(id: string, status: AccountStatus, reason: string, adminUserId: string): Promise<UserRecord> {
    const updated = await this.applyStatus(id, status, reason, adminUserId);
    void this.notifications.accountDecision(id, status, reason.trim()); // ACC-06, never blocks the decision
    return updated;
  }

  private applyStatus(id: string, status: AccountStatus, reason: string, adminUserId: string): Promise<UserRecord> {
    if (status === 'suspended' && !reason.trim()) {
      throw new ApiError(400, 'A reason is required to suspend an account.');
    }
    return this.update(id, {
      status,
      statusReason: status === 'suspended' ? reason.trim() : '',
      statusChangedAt: new Date().toISOString(),
      statusChangedBy: adminUserId,
    });
  }

  remove(id: string): Promise<void> {
    return this.api.remove(RESOURCE, id);
  }
}
