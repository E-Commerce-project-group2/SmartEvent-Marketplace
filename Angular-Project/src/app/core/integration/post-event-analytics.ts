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

/** AIF-30: what the event's records say about suppliers, bookings, the customer's own reviews and what went wrong. */
export interface EventOutcomes {
  suppliers: { id: string; name: string; records: number; completed: number; cancelled: number; late: number; rating: number | null; reviews: number }[];
  efficiency: { records: number; completed: number; cancelled: number; completedPct: number | null; requirementsLinkedPct: number | null };
  feedback: { count: number; average: number | null; items: { name: string; rating: number; title: string }[] };
  issues: string[];
}

export interface OutcomeReview { rating: number; title: string; status: string; sourceRef: { refId: string } | null }

const DONE: Record<'orders' | 'rentals' | 'bookings', string[]> = { orders: ['delivered', 'completed'], rentals: ['returned', 'completed'], bookings: ['completed'] };
const STOPPED = ['cancelled', 'rejected'];
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

/**
 * Built only from stored records: linked orders, rentals and bookings, the event's requirements and tasks, and the
 * published reviews the customer wrote about these records. Nothing is estimated; a missing value stays missing.
 * `today` is YYYY-MM-DD (overdue tasks).
 */
export function eventOutcomes(event: EventModel, links: EventLinks | null, reviews: readonly OutcomeReview[], today: string): EventOutcomes {
  const kinds = ['orders', 'rentals', 'bookings'] as const;
  const rows = kinds.flatMap((k) => (links?.[k] ?? []).map((r) => ({ kind: k, r })));
  const isDone = (kind: typeof kinds[number], status: string) => DONE[kind].includes(status);
  const isLate = (r: EventLinks['orders'][number]) => {
    const d = r.delivery;
    return !!d && ((!!d.scheduledOn && !!d.completedOn && d.completedOn > d.scheduledOn) || (!!d.returnOn && !!d.returnedOn && d.returnedOn > d.returnOn));
  };
  const mine = reviews.filter((v) => v.status === 'published' && v.sourceRef && Number.isFinite(v.rating) && v.rating >= 1 && v.rating <= 5);
  const reviewOf = (id: string) => mine.filter((v) => v.sourceRef!.refId === id);

  const bySupplier = new Map<string, EventOutcomes['suppliers'][number] & { ratings: number[] }>();
  for (const { kind, r } of rows) {
    if (!r.supplier) continue;
    const s = bySupplier.get(r.supplier.id) ?? { id: r.supplier.id, name: r.supplier.name, records: 0, completed: 0, cancelled: 0, late: 0, rating: null, reviews: 0, ratings: [] };
    s.records++;
    if (isDone(kind, r.status)) s.completed++;
    if (STOPPED.includes(r.status)) s.cancelled++;
    if (isLate(r)) s.late++;
    s.ratings.push(...reviewOf(r.id).map((v) => v.rating));
    bySupplier.set(r.supplier.id, s);
  }
  const suppliers = [...bySupplier.values()].map(({ ratings, ...s }) => ({ ...s, rating: avg(ratings), reviews: ratings.length }));

  const completed = rows.filter(({ kind, r }) => isDone(kind, r.status)).length;
  const cancelled = rows.filter(({ r }) => STOPPED.includes(r.status)).length;
  const reqs = event.requirements ?? [];
  const efficiency = {
    records: rows.length, completed, cancelled,
    completedPct: rows.length ? Math.round((completed / rows.length) * 100) : null,
    requirementsLinkedPct: reqs.length ? Math.round((reqs.filter((q) => q.status !== 'open').length / reqs.length) * 100) : null,
  };

  const names = new Map(rows.map(({ r }) => [r.id, r.name]));
  const fb = mine.filter((v) => names.has(v.sourceRef!.refId));
  const feedback = { count: fb.length, average: avg(fb.map((v) => v.rating)), items: fb.map((v) => ({ name: names.get(v.sourceRef!.refId) ?? '', rating: v.rating, title: v.title })) };

  const issues: string[] = [];
  for (const { r } of rows) {
    if (STOPPED.includes(r.status)) issues.push(`${r.name}: ${r.status}${r.supplier ? ' (' + r.supplier.name + ')' : ''}`);
    else if (isLate(r)) issues.push(`${r.name}: late ${r.delivery?.returnedOn && r.delivery.returnOn && r.delivery.returnedOn > r.delivery.returnOn ? 'return' : 'delivery'}${r.supplier ? ' (' + r.supplier.name + ')' : ''}`);
  }
  const open = reqs.filter((q) => q.status === 'open');
  if (open.length) issues.push(`Requirements without a supplier: ${open.map((q) => q.label).join(', ')}`);
  const overdue = (event.tasks ?? []).filter((t) => t.status === 'open' && !!t.dueDate && t.dueDate < today);
  if (overdue.length) issues.push(`Tasks left open after their due date: ${overdue.map((t) => t.title).join(', ')}`);
  const low = fb.filter((v) => v.rating <= 2);
  for (const v of low) issues.push(`Low rating (${v.rating}/5): ${names.get(v.sourceRef!.refId)}`);
  return { suppliers, efficiency, feedback, issues };
}
