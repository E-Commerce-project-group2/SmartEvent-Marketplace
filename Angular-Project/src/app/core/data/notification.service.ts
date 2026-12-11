import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import type { UserRole } from '../auth/auth.models';
import type { NotificationRecord, NotificationReference } from '../models/notification.model';
import { SARA_MOCK_API } from '../services/sara-mock-api';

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
      console.warn('Notification not stored (notifications resource unavailable):', err instanceof Error ? err.message : err);
      return false;
    }
  }

  async listFor(userId: string, role: UserRole): Promise<NotificationRecord[]> {
    const [direct, broadcast] = await Promise.all([
      this.api.list<NotificationRecord>(RESOURCE, { recipientUserId: userId }),
      this.api.list<NotificationRecord>(RESOURCE, { recipientRole: role }),
    ]);
    return [
      ...direct.filter((row) => row.recipientUserId === userId),
      ...broadcast.filter((row) => !row.recipientUserId && row.recipientRole === role)
        .map((row) => ({ ...row, isRead: row.isRead || localStorage.getItem(roleReadKey(userId, row.id)) === '1' })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async unreadCount(userId: string, role: UserRole): Promise<number> {
    return (await this.listFor(userId, role)).filter((row) => !row.isRead).length;
  }

  async markRead(id: string, userId: string, role: UserRole): Promise<void> {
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
