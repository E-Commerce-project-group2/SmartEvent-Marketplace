import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { formatEventDate } from '../../features/customer/events/event.helpers';
import { EventService } from '../../features/customer/events/services/event.service';
import type { UserRole } from '../auth/auth.models';
import { NotificationService } from '../data/notification.service';
import type { NotificationRecord, NotificationReference } from '../models/notification.model';
import { TransactionDeadlinesService } from './transaction-deadlines.service';

interface Reminder {
  type: 'event_upcoming' | 'delivery_due' | 'return_due' | 'payment_due';
  date: string;
  label: string;
  link: string;
  relatedRef: NotificationReference;
}

export type DeadlineReminder = Omit<Reminder, 'type'> & { type: 'delivery_due' | 'return_due' | 'payment_due' };

export interface DeadlineFeed {
  reminders: DeadlineReminder[];
  incomplete: boolean;
}

export const NOTIFICATION_DEADLINES = new InjectionToken<{
  listFor(userId: string): Promise<DeadlineReminder[] | DeadlineFeed>;
}>('Notification deadlines from the order and rental owners', { providedIn: 'root', factory: () => inject(TransactionDeadlinesService) });

const TITLES = {
  event_upcoming: 'Upcoming event',
  delivery_due: 'Delivery due',
  return_due: 'Rental return due',
  payment_due: 'Payment due',
};

@Injectable({ providedIn: 'root' })
export class NotificationReminderService {
  private readonly events = inject(EventService);
  private readonly notifications = inject(NotificationService);
  private readonly deadlines = inject(NOTIFICATION_DEADLINES, { optional: true });
  private readonly issued = new Set<string>();

  async refresh(userId: string, role: UserRole, inbox: NotificationRecord[], now = new Date()): Promise<{ added: boolean; incomplete: boolean }> {
    const today = formatEventDate(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDay = formatEventDate(tomorrow);
    const [eventResult, deadlineResult] = await Promise.allSettled([
      role === 'customer' ? this.eventReminders(userId) : Promise.resolve([]),
      this.deadlines?.listFor(userId) ?? Promise.resolve([]),
    ]);
    const deadlines = deadlineResult.status === 'fulfilled' ? deadlineResult.value : [];
    const reminders = [
      ...(eventResult.status === 'fulfilled' ? eventResult.value : []),
      ...(Array.isArray(deadlines) ? deadlines : deadlines.reminders),
    ];
    let incomplete = eventResult.status === 'rejected' || deadlineResult.status === 'rejected' ||
      (!Array.isArray(deadlines) && deadlines.incomplete);
    let added = false;
    for (const reminder of reminders) {
      if (reminder.date !== today && reminder.date !== nextDay) continue;

      const { type, date, label, link, relatedRef } = reminder;
      const key = JSON.stringify([userId, type, relatedRef.type, relatedRef.refId, date]);
      if (this.issued.has(key) || inbox.some((row) => row.recipientUserId === userId &&
        row.type === type && row.relatedRef?.type === relatedRef.type && row.relatedRef.refId === relatedRef.refId &&
        row.message.endsWith(` ${date}.`))) continue;

      this.issued.add(key);
      let sent = false;
      try {
        sent = await this.notifications.notifyUser(
          userId, type, TITLES[type], `${label} is scheduled for ${date}.`, link, relatedRef,
        );
        added = sent || added;
        incomplete = !sent || incomplete;
      } finally {
        if (!sent) this.issued.delete(key);
      }
    }
    return { added, incomplete };
  }

  private async eventReminders(userId: string): Promise<Reminder[]> {
    const events = await firstValueFrom(this.events.getAccessibleEvents(userId));
    return events.filter((event) => event.status !== 'cancelled' && event.status !== 'completed')
      .map((event) => ({
        type: 'event_upcoming',
        date: event.date,
        label: event.name,
        link: `/events/${encodeURIComponent(event.id)}`,
        relatedRef: { type: 'event', refId: event.id },
      }));
  }
}
