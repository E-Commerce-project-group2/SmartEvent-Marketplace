import type { EventModel } from '../../features/customer/events/models/event.model';
import type { EventLinks } from '../../features/customer/events/services/event-links';

/**
 * AI-EVT-10 / post-event analytics. Pure and deterministic: the same event and linked records always give the same numbers.
 * Money is never guessed: a linked record with no confirmed spend makes the spend "unknown" instead of counting it as 0.
 */
export interface PostEventReport {
  eventId: string;
  /** Reports are only produced for completed events. */
  ready: boolean;
  reason: string;
  budgetJod: number;
  /** null when at least one linked record has no confirmed spend. */
  spentJod: number | null;
  /** budget - spent; null with spent. Negative = over budget. */
  varianceJod: number | null;
  unknownSpendRecords: string[];
  requirements: { total: number; done: number; open: number };
  tasks: { total: number; done: number };
  /** Percent of requirements done (0-100, whole number), null when there are none. */
  requirementsDonePct: number | null;
  /** Categories whose confirmed spend is not known or not tracked; spend per category is not stored, so only planned amounts are listed. */
  plannedByCategory: { category: string; planned: number }[];
  linkedCounts: { orders: number; rentals: number; bookings: number };
}

const okMoney = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const fils = (n: number) => Math.round(n * 1000);

export function buildPostEventReport(event: EventModel, links: EventLinks | null): PostEventReport {
  const budgetJod = okMoney(event.budget?.total) ? event.budget.total : 0;
  const reqs = event.requirements ?? [];
  const done = reqs.filter((r) => r.status === 'done').length;
  const tasks = event.tasks ?? [];
  const base = {
    eventId: event.id,
    budgetJod,
    requirements: { total: reqs.length, done, open: reqs.length - done },
    tasks: { total: tasks.length, done: tasks.filter((t) => t.status === 'done').length },
    requirementsDonePct: reqs.length ? Math.round((done / reqs.length) * 100) : null,
    plannedByCategory: (event.budget?.allocations ?? []).filter((a) => okMoney(a.planned)).map((a) => ({ category: a.category, planned: a.planned })),
    linkedCounts: { orders: links?.orders.length ?? 0, rentals: links?.rentals.length ?? 0, bookings: links?.bookings.length ?? 0 },
  };
  if (event.status !== 'completed') {
    return { ...base, ready: false, reason: 'The report is available after the event is marked completed.', spentJod: null, varianceJod: null, unknownSpendRecords: [] };
  }
  if (!links) {
    return { ...base, ready: true, reason: 'Linked orders, rentals and bookings could not be loaded, so spending is unknown.', spentJod: null, varianceJod: null, unknownSpendRecords: [] };
  }
  const records = [...links.orders, ...links.rentals, ...links.bookings].filter((r) => !['cancelled', 'rejected'].includes(r.status));
  const unknown = records.filter((r) => !okMoney(r.spendJod)).map((r) => r.name || r.id);
  if (unknown.length) {
    return { ...base, ready: true, reason: 'Some linked records have no confirmed amount.', spentJod: null, varianceJod: null, unknownSpendRecords: unknown };
  }
  const spent = records.reduce((sum, r) => sum + fils(r.spendJod as number), 0) / 1000;
  return { ...base, ready: true, reason: '', spentJod: spent, varianceJod: (fils(budgetJod) - fils(spent)) / 1000, unknownSpendRecords: [] };
}
