import { Component, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserService } from '../../../../core/data/user.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import { USER_ROLES } from '../../../../core/data/user-company.models';
import type { AccountStatus, UserRecord } from '../../../../core/data/user-company.models';
import { AdminRecords } from '../../admin-records';

@Component({
  selector: 'app-admin-manage-users',
  standalone: false,
  templateUrl: './admin-manage-users.component.html',
  styleUrls: ['../../admin-page.css'],
})
export class AdminManageUsersComponent {
  private readonly users = inject(UserService);
  readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  notificationFailed = false;
  readonly records = new AdminRecords<UserRecord>();
  readonly roles = USER_ROLES;
  query = '';
  role = '';
  reasons: Partial<Record<string, string>> = {};

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.users.list());
  }

  get visible(): UserRecord[] {
    const query = this.query.trim().toLowerCase();
    return this.records.rows.filter((user) =>
      (!this.role || user.role === this.role) && `${user.name} ${user.email}`.toLowerCase().includes(query),
    ).sort((a, b) => a.name.localeCompare(b.name));
  }

  async change(user: UserRecord, status: AccountStatus): Promise<void> {
    const admin = this.auth.user();
    if (admin?.role !== 'admin' || user.role === 'admin' || user.status === status || this.records.saving) return;
    const reason = this.reasons[user.id]?.trim() ?? '';
    this.notificationFailed = false;
    if (await this.records.save(async () => {
      const { record, notified } = await this.users.decide(user.id, status, reason, admin.id, user.updatedAt);
      this.notificationFailed = !notified;
      return record;
    })) {
      delete this.reasons[user.id];
    }
  }
}
