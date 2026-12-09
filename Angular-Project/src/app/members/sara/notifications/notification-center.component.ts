import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, Input, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { merge, timer } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/data/notification.service';
import type { NotificationRecord } from '../../../core/models/notification.model';
import { NotificationReminderService } from '../../../core/services/notification-reminder.service';

@Component({
  selector: 'app-notification-center',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, RouterLink, FormsModule],
  templateUrl: './notification-center.component.html',
  styleUrls: ['./notification-center.component.css'],
})
export class NotificationCenterComponent {
  @Input() compact = false;
  private readonly auth = inject(AuthService);
  private readonly service = inject(NotificationService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  rows: NotificationRecord[] = [];
  loading = false;
  error = '';
  reminderError = '';
  marking: string | null = null;
  filter = 'all';
  type = '';
  showAll = false;
  private recipient = '';

  ngOnInit(): void {
    merge(timer(0, 30_000), this.service.changes$)
      .pipe(takeUntilDestroyed(this.destroy)).subscribe(() => void this.load());
  }

  get signedIn(): boolean { return !!this.auth.user(); }
  get isAdmin(): boolean { return this.auth.user()?.role === 'admin'; }

  get currentRows(): NotificationRecord[] {
    return this.auth.user()?.id === this.recipient ? this.rows : [];
  }

  get count(): number { return this.currentRows.filter((row) => !row.isRead).length; }
  get types(): string[] { return [...new Set(this.currentRows.map((row) => row.type))].sort(); }

  get visible(): NotificationRecord[] {
    const records = this.currentRows.filter((row) => (!this.type || row.type === this.type) &&
      (this.filter === 'all' || row.isRead === (this.filter === 'read')));
    return this.compact && !this.showAll ? records.slice(0, 6) : records;
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user || this.loading || this.marking) return;
    this.loading = true;
    this.error = '';
    this.reminderError = '';
    try {
      let rows = await this.service.listFor(user.id, user.role);
      if (this.auth.user()?.id === user.id) {
        try {
          const reminders = this.injector.get(NotificationReminderService);
          const result = await reminders.refresh(user.id, user.role, rows);
          if (result.incomplete) this.reminderError = 'Some reminders could not be refreshed.';
          if (result.added) rows = await this.service.listFor(user.id, user.role);
        } catch {
          this.reminderError = 'Reminders could not be refreshed.';
        }
      }
      if (this.auth.user()?.id === user.id) {
        this.rows = rows;
        this.recipient = user.id;
        if (!this.types.includes(this.type)) this.type = '';
      }
    } catch {
      if (this.auth.user()?.id === user.id) this.error = 'Could not load notifications. Try again.';
    } finally {
      this.loading = false;
    }
  }

  async markRead(row: NotificationRecord): Promise<void> {
    const user = this.auth.user();
    if (!user || this.loading || this.marking || row.isRead || user.id !== this.recipient) return;
    this.marking = row.id;
    this.error = '';
    try {
      await this.service.markRead(row.id, user.id, user.role);
      if (this.auth.user()?.id === user.id) {
        this.rows = this.rows.map((item) => item.id === row.id ? { ...item, isRead: true } : item);
      }
    } catch {
      if (this.auth.user()?.id === user.id) this.error = 'Could not mark the notification as read. Try again.';
    } finally {
      this.marking = null;
    }
  }

  linkFor(row: NotificationRecord): string | null {
    return /^\/(?![\/\\])/.test(row.link) && !row.link.includes('\\') ? row.link : null;
  }
}
