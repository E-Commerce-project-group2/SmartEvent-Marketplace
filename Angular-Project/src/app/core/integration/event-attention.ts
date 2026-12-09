import type { EventModel } from '../../features/customer/events/models/event.model';

/**
 * Proactive assistance (DFD C49, a proposed enhancement). Runs when the event page is opened, on the event's own saved data:
 * there is no background job and no push (that would need an external service). Deterministic rules, no model, no writes.
 */
export interface Attention { code: string; level: 'warning' | 'info'; message: string }

const DAY = 86_400_000;

export function eventAttention(e: EventModel, actualSpent: number | null, now = Date.now()): Attention[] {
  if (e.status === 'cancelled' || e.status === 'completed') return [];
  const out: Attention[] = [];
  const when = Date.parse(`${e.date}T${e.startTime || '00:00'}`);
  const daysLeft = Number.isFinite(when) ? Math.ceil((when - now) / DAY) : null;
  if (daysLeft !== null && daysLeft < 0) {
    out.push({ code: 'date-passed', level: 'warning', message: 'The event date has passed. Mark the event as completed or cancelled.' });
    return out;
  }
  const soon = daysLeft !== null && daysLeft <= 14;
  if (soon && e.venue?.mode === 'undecided') out.push({ code: 'no-venue', level: 'warning', message: `The event is in ${daysLeft} days and the venue is not decided yet.` });
  const open = (e.requirements ?? []).filter((r) => r.status === 'open').length;
  if (soon && open) out.push({ code: 'open-requirements', level: 'warning', message: `${open} requirements are still open with ${daysLeft} days left.` });
  const today = new Date(now).toISOString().slice(0, 10);
  const late = (e.tasks ?? []).filter((t) => t.status === 'open' && t.dueDate && t.dueDate < today).length;
  if (late) out.push({ code: 'overdue-tasks', level: 'warning', message: `${late} tasks are past their due date.` });
  const planned = Math.round((e.budget?.allocations ?? []).reduce((s, a) => s + (Number(a.planned) || 0), 0) * 1000) / 1000;
  const total = Number(e.budget?.total) || 0;
  if (total > 0 && planned > total) out.push({ code: 'over-planned', level: 'warning', message: `Planned allocations (${planned.toFixed(3)} JOD) exceed the budget (${total.toFixed(3)} JOD).` });
  if (total > 0 && actualSpent !== null && actualSpent > total) out.push({ code: 'over-spent', level: 'warning', message: `Linked spending (${actualSpent.toFixed(3)} JOD) is above the budget (${total.toFixed(3)} JOD).` });
  if (daysLeft !== null && daysLeft <= 7 && !(e.schedule ?? []).length) out.push({ code: 'no-schedule', level: 'info', message: 'The event is within a week and has no schedule yet. The schedule generator can draft one for you to approve.' });
  return out;
}
