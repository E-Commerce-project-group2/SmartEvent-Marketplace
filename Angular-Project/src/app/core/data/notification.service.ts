import { Injectable, inject } from '@angular/core';
import { MockApiService } from './mock-api.service';

export type NotificationType =
  | 'company_approved'
  | 'company_rejected'
  | 'company_suspended'
  | 'company_reactivated'
  | 'account_activated'
  | 'account_suspended'
  | 'account_reactivated';

export interface NotificationPayload {
  userId: string; // users.id of the receiver
  type: NotificationType;
  title: string;
  message: string;
  link: string; // in-app route to open
}

const RESOURCE = 'notifications';

/**
 * ACC-06: notification triggers for account and company decisions.
 * The `notifications` resource belongs to the notifications task (NTF). Until it exists in MockAPI the write is
 * skipped quietly: a failed notification must never undo or block the admin's decision.
 * Fields written: userId, type, title, message, link, read (false), createdAt.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(MockApiService);

  async notify(n: NotificationPayload): Promise<boolean> {
    try {
      await this.api.create(RESOURCE, { ...n, read: false, createdAt: new Date().toISOString() });
      return true;
    } catch (err) {
      console.warn('Notification not stored (notifications resource unavailable):', err instanceof Error ? err.message : err);
      return false;
    }
  }

  companyDecision(userId: string, status: 'approved' | 'rejected' | 'suspended' | 'pending', companyName: string, reason: string): Promise<boolean> {
    const why = reason ? ` Reason: ${reason}` : '';
    switch (status) {
      case 'approved':
        return this.notify({ userId, type: 'company_approved', title: 'Company approved', message: `${companyName} was approved and is now visible to customers.`, link: '/dashboard/company' });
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
