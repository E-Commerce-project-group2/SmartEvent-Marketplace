import type { EventModel } from '../../features/customer/events/models/event.model';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';

/** AI-SHOP-03/04: reminders from the customer's own events. Done or linked requirements are never suggested again. */
export interface EventSuggestion {
  eventId: string;
  eventName: string;
  date: string;
  daysLeft: number;
  open: { requirementId: string; label: string; category: string; quantity: number }[];
  tasksOpen: number;
}

const DAY = 86_400_000;

export function eventSuggestions(events: readonly EventModel[], userId: string, today: string, horizonDays = 60): EventSuggestion[] {
  return events
    .filter((e) => e.userId === userId && (e.status === 'planning' || e.status === 'confirmed') && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    .map((e) => ({ e, daysLeft: Math.round((Date.parse(e.date) - Date.parse(today)) / DAY) }))
    .filter(({ daysLeft }) => daysLeft >= 0 && daysLeft <= horizonDays)
    .map(({ e, daysLeft }) => ({
      eventId: e.id, eventName: e.name, date: e.date, daysLeft,
      open: (e.requirements ?? []).filter((r) => r.status === 'open' && !r.linked).map((r) => ({ requirementId: r.id, label: r.label, category: r.category, quantity: r.quantity })),
      tasksOpen: (e.tasks ?? []).filter((t) => t.status === 'open').length,
    }))
    .filter((s) => s.open.length || s.tasksOpen)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Quotations of one request side by side: totals computed here, expired or superseded versions marked, never chosen by the model. */
export interface QuoteComparisonRow {
  quoteId: string;
  companyId: string;
  version: number;
  totalJod: number | null;
  validUntil: string;
  usable: boolean;
  note: string;
}

export function compareQuotes(request: QuoteRequest, now: number): QuoteComparisonRow[] {
  const latest = new Map<string, number>();
  for (const q of request.quotes ?? []) latest.set(q.companyId, Math.max(latest.get(q.companyId) ?? 0, q.version));
  return (request.quotes ?? []).map((q) => {
    const total = q.currency === 'JOD' && q.items?.every((i) => Number.isFinite(i.subtotal)) ? Math.round(q.items.reduce((s, i) => s + i.subtotal * 1000, 0)) / 1000 : null;
    const expired = !(Date.parse(q.validUntil) > now);
    const superseded = q.version < (latest.get(q.companyId) ?? 0);
    const note = request.acceptedQuoteId === q.id ? 'accepted' : superseded ? 'replaced by a newer version' : expired ? 'expired' : total === null ? 'no JOD total' : '';
    return { quoteId: q.id, companyId: q.companyId, version: q.version, totalJod: total, validUntil: q.validUntil, usable: !note || note === 'accepted', note };
  }).sort((a, b) => (a.totalJod ?? Infinity) - (b.totalJod ?? Infinity));
}

export const EVENT_TYPES_ALLOWED = ['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Other'] as const;

export function newEventProblem(input: { name: string; type: string; date: string; attendees: number; budget: number }, today: string): string {
  if (!input.name?.trim() || input.name.length > 100) return 'Give the event a name (up to 100 characters).';
  if (!(EVENT_TYPES_ALLOWED as readonly string[]).includes(input.type)) return `The event type must be one of ${EVENT_TYPES_ALLOWED.join(', ')}.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < today) return 'Choose an event date from today on.';
  if (!Number.isSafeInteger(input.attendees) || input.attendees < 1 || input.attendees > 20_000) return 'Attendees must be a whole number from 1 to 20,000.';
  if (!Number.isFinite(input.budget) || input.budget < 0) return 'The budget must be zero or more.';
  return '';
}

export function requirementProblem(r: { label: string; category: string; quantity: number }): string {
  if (!r.label?.trim() || r.label.length > 120) return 'The requirement needs a name.';
  if (!Number.isSafeInteger(r.quantity) || r.quantity < 1 || r.quantity > 20_000) return 'The quantity must be a whole number from 1 to 20,000.';
  return '';
}
