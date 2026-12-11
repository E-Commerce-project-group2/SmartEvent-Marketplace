import { formatEventDate } from '../../features/customer/events/event.helpers';
import type { EventModel } from '../../features/customer/events/models/event.model';
import type { NotificationReference } from '../models/notification.model';

export interface Reminder {
  type: 'event_upcoming' | 'event_milestone' | 'task_due' | 'delivery_due' | 'return_due' | 'payment_due';
  date: string;
  label: string;
  /** Full text when the default "<label> is scheduled for <date>." does not fit. Must end with " <date>." */
  message?: string;
  link: string;
  relatedRef: NotificationReference;
}

/**
 * AIF-28: the reminders one event gives one team member: the event day, a one-week check while requirements are still
 * open, and the member's own open tasks on their due date. Each is sent on its day or the day before.
 */
export function eventMilestones(event: EventModel, userId: string): Reminder[] {
  const link = `/events/${encodeURIComponent(event.id)}`;
  const ref: NotificationReference = { type: 'event', refId: event.id };
  const out: Reminder[] = [{ type: 'event_upcoming', date: event.date, label: event.name, link, relatedRef: ref }];
  const open = (event.requirements ?? []).filter((r) => r.status === 'open').length;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(event.date ?? '') ? new Date(`${event.date}T12:00:00`) : null;
  if (day && open > 0) {
    day.setDate(day.getDate() - 7);
    const date = formatEventDate(day);
    out.push({ type: 'event_milestone', date, label: event.name, link, relatedRef: ref,
      message: `${event.name} is one week away (${event.date}) and ${open} requirements still have no supplier. Check on ${date}.` });
  }
  for (const task of event.tasks ?? []) {
    if (task.status !== 'open' || task.assigneeUserId !== userId || !task.dueDate) continue;
    out.push({ type: 'task_due', date: task.dueDate, label: `${task.title} (${event.name})`, link: link + '#event-tasks', relatedRef: ref });
  }
  return out;
}
