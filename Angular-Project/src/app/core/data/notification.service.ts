import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import type { UserRole } from '../auth/auth.models';
import type { NotificationRecord, NotificationReference } from '../models/notification.model';
import { SARA_MOCK_API } from '../services/sara-mock-api';
import { ApiError } from './mock-api.service';

export type NotificationType =
  | 'company_approved'
  | 'company_rejected'
  | 'company_suspended'
  | 'company_reactivated'
  | 'account_activated'
  | 'account_suspended'
  | 'account_reactivated'
  | 'event_collaborator_invited'
  | 'event_updated'
  | 'event_cancelled'
  | 'event_upcoming'
  | 'event_milestone'
  | 'task_due'
  | 'account_review'
  | 'low_stock'
  | 'order_status'
  | 'rental_request'
  | 'rental_status'
  | 'payment_due'
  | 'delivery_due'
  | 'return_due'
  | 'booking_request'
  | 'booking_status'
  | 'contact_message';

export interface NotificationPayload {
  userId: string; // users.id of the receiver
  type: NotificationType;
  title: string;
  message: string;
  link: string; // in-app route to open
  relatedRef?: NotificationReference;
}

const RESOURCE = 'notifications';
const LOCAL_NOTIFICATIONS_KEY = 'smartevent:local-notifications:v1';

function localNotifications(): NotificationRecord[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOCAL_NOTIFICATIONS_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((row): row is NotificationRecord =>
      !!row && typeof row === 'object' && typeof row.id === 'string' && typeof row.type === 'string' &&
      typeof row.title === 'string' && typeof row.message === 'string' && typeof row.link === 'string',
    ) : [];
  } catch {
    return [];
  }
}

function saveLocalNotifications(rows: NotificationRecord[]): boolean {
  try {
    localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(SARA_MOCK_API);
  private readonly changes = new Subject<void>();
  readonly changes$ = this.changes.asObservable();

  async notify(n: NotificationPayload): Promise<boolean> {
    const { userId, ...content } = n;
    return this.create(userId, null, content);
  }

  notifyUser(userId: string, type: NotificationType, title: string, message: string, link: string, relatedRef?: NotificationReference): Promise<boolean> {
    return this.notify({ userId, type, title, message, link, relatedRef });
  }

  notifyRole(role: UserRole, type: NotificationType, title: string, message: string, link: string, relatedRef?: NotificationReference): Promise<boolean> {
    return this.create(null, role, { type, title, message, link, relatedRef });
  }

  private async create(userId: string | null, role: UserRole | null, content: Omit<NotificationPayload, 'userId'>): Promise<boolean> {
    if (!userId && !role) return false;
    try {
      await this.api.create(RESOURCE, {
        ...content,
        recipientUserId: userId,
        recipientRole: role,
        relatedRef: content.relatedRef ?? null,
        contact: null,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
      this.changes.next();
      return true;
    } catch (err) {
      // MockAPI caps this shared collection at 100 rows. Keep alerts available in this browser instead of dropping them.
      if (err instanceof ApiError && err.status === 400 && this.storeLocally(userId, role, content)) {
        console.warn('Notification API is full; stored this notification in this browser only.');
        this.changes.next();
        return true;
      }
      console.warn('Notification not stored (notifications resource unavailable):', err instanceof Error ? err.message : err);
      return false;
    }
  }

  private storeLocally(userId: string | null, role: UserRole | null, content: Omit<NotificationPayload, 'userId'>): boolean {
    if (typeof localStorage === 'undefined') return false;
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const row: NotificationRecord = {
      id: `local-${id}`,
      recipientUserId: userId,
      recipientRole: role,
      type: content.type,
      title: content.title,
      message: content.message,
      link: content.link,
      relatedRef: content.relatedRef ?? null,
      contact: null,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    const rows = localNotifications();
    rows.unshift(row);
    return saveLocalNotifications(rows.slice(0, 100));
  }

  async listFor(userId: string, role: UserRole): Promise<NotificationRecord[]> {
    const local = localNotifications().filter((row) => row.recipientUserId === userId || (!row.recipientUserId && row.recipientRole === role));
    let direct: NotificationRecord[] = [];
    let broadcast: NotificationRecord[] = [];
    try {
      [direct, broadcast] = await Promise.all([
        this.api.list<NotificationRecord>(RESOURCE, { recipientUserId: userId }),
        this.api.list<NotificationRecord>(RESOURCE, { recipientRole: role }),
      ]);
    } catch (error) {
      if (!local.length) throw error;
    }
    const localDirect = local.filter((row) => row.recipientUserId === userId);
    const localBroadcast = local.filter((row) => !row.recipientUserId && row.recipientRole === role)
      .map((row) => ({ ...row, isRead: row.isRead || localStorage.getItem(roleReadKey(userId, row.id)) === '1' }));
    return [
      ...direct.filter((row) => row.recipientUserId === userId),
      ...broadcast.filter((row) => !row.recipientUserId && row.recipientRole === role)
        .map((row) => ({ ...row, isRead: row.isRead || localStorage.getItem(roleReadKey(userId, row.id)) === '1' })),
      ...localDirect,
      ...localBroadcast,
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async unreadCount(userId: string, role: UserRole): Promise<number> {
    return (await this.listFor(userId, role)).filter((row) => !row.isRead).length;
  }

  async markRead(id: string, userId: string, role: UserRole): Promise<void> {
    if (id.startsWith('local-')) {
      const rows = localNotifications();
      const row = rows.find((item) => item.id === id);
      if (row?.recipientUserId === userId) {
        if (!row.isRead) {
          row.isRead = true;
          if (!saveLocalNotifications(rows)) throw new Error('Could not save notification state in this browser.');
          this.changes.next();
        }
        return;
      }
      if (row && !row.recipientUserId && row.recipientRole === role) {
        localStorage.setItem(roleReadKey(userId, id), '1');
        this.changes.next();
        return;
      }
      throw new Error('Notification is unavailable for this account.');
    }
    const row = await this.api.get<NotificationRecord>(RESOURCE, id);
    if (row?.recipientUserId === userId) {
      if (!row.isRead) {
        await this.api.update(RESOURCE, id, { isRead: true });
        this.changes.next();
      }
      return;
    }
    if (row && !row.recipientUserId && row.recipientRole === role) {
      // A role-wide row is shared, so one reader's state stays on their browser.
      localStorage.setItem(roleReadKey(userId, id), '1');
      this.changes.next();
      return;
    }
    throw new Error('Notification is unavailable for this account.');
  }

  /** Call once for a new member from the successful event save callback. */
  notifyCollaboratorAdded(userId: string, eventId: string, eventName: string): Promise<boolean> {
    return this.notify({
      userId,
      type: 'event_collaborator_invited',
      title: 'Event invitation',
      message: `You were added to ${eventName}.`,
      link: `/events/${encodeURIComponent(eventId)}`,
      relatedRef: { type: 'event', refId: eventId },
    });
  }

  notifyEventChange(userId: string, eventId: string, eventName: string, change: 'updated' | 'cancelled'): Promise<boolean> {
    return this.notifyUser(
      userId, `event_${change}`, change === 'cancelled' ? 'Event cancelled' : 'Event updated',
      `${eventName} was ${change}.`, `/events/${encodeURIComponent(eventId)}`, { type: 'event', refId: eventId },
    );
  }

  notifyBookingStatus(userId: string, bookingId: string, bookingName: string, status: string, link: string): Promise<boolean> {
    return this.notifyUser(
      userId, 'booking_status', 'Booking updated', `${bookingName} is now ${status}.`,
      link, { type: 'booking', refId: bookingId },
    );
  }

  companyDecision(userId: string, status: 'approved' | 'rejected' | 'suspended' | 'pending', companyName: string, reason: string): Promise<boolean> {
    const why = reason ? ` Reason: ${reason}` : '';
    switch (status) {
      case 'approved':
        return this.notify({ userId, type: 'company_approved', title: 'Company approved', message: `${companyName} was approved and is now visible to customers.`, link: '/auth/pending' });
      case 'rejected':
        return this.notify({ userId, type: 'company_rejected', title: 'Company rejected', message: `${companyName} was not approved.${why}`, link: '/auth/pending' });
      case 'suspended':
        return this.notify({ userId, type: 'company_suspended', title: 'Company suspended', message: `${companyName} was suspended.${why}`, link: '/auth/pending' });
      default:
        return this.notify({ userId, type: 'company_reactivated', title: 'Company under review', message: `${companyName} is back in review.`, link: '/auth/pending' });
    }
  }

  accountDecision(userId: string, status: 'active' | 'suspended' | 'pending', reason: string): Promise<boolean> {
    if (status === 'suspended') {
      return this.notify({ userId, type: 'account_suspended', title: 'Account suspended', message: `Your account was suspended.${reason ? ` Reason: ${reason}` : ''}`, link: '/auth/login' });
    }
    return this.notify({ userId, type: status === 'active' ? 'account_activated' : 'account_reactivated', title: 'Account active', message: 'Your account is active.', link: '/' });
  }
}

function roleReadKey(userId: string, id: string): string {
  return `smartevent:notification-read:${encodeURIComponent(userId)}:${encodeURIComponent(id)}`;
}
