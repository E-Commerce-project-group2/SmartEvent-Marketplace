import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { formatEventDate, getEventRole } from '../../features/customer/events/event.helpers';
import type { EventModel, EventTeamMember } from '../../features/customer/events/models/event.model';
import { CommentService } from '../../features/customer/events/services/comment.service';
import { EventService } from '../../features/customer/events/services/event.service';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { BookingService } from '../services/booking.service';
import { buildBudgetLedger } from './event-budget-ledger';
import type { PaymentLike } from './event-budget-ledger';
import type { ReviewInput, ReviewRecord } from './event-plan-review';
import { checkDraft, planPermissions, toEventTasks } from './event-team-plan';
import type { TeamPlanDraft } from './event-team-plan';

export interface OpenEvent { event: EventModel; role: EventTeamMember['role']; userId: string }
export interface PlanSaveOutcome { event: EventModel; savedTasks: number; messageSent: boolean; notified: number; warnings: string[] }

/**
 * Access and saved records for the two event-scoped AI tools (AIF-25 review, AIF-26 team plan).
 * - `open` is the only way a tool reads an event: the signed-in customer must be the owner or a member of that event, otherwise the
 *   same "unavailable" answer is given whether the event does not exist or belongs to someone else.
 * - Payments, bookings, orders and rentals belong to the event owner's account, so only the owner's review includes them.
 * - Saving re-opens the event (fresh role, fresh roster) and re-validates the confirmed draft before anything is written.
 * Browser-only checks: MockAPI has no access control, so this is not server-side security.
 */
@Injectable({ providedIn: 'root' })
export class EventAiAccessService {
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly comments = inject(CommentService);
  private readonly notifications = inject(NotificationService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);
  private readonly quotes = inject(QuoteRequestService);
  private readonly companies = inject(CompanyService);

  /** The event and the current user's role in it. Throws one neutral error for "not found" and "not yours". */
  async open(eventId: string): Promise<OpenEvent> {
    const user = this.auth.user();
    if (!user || user.role !== 'customer' || user.status !== 'active') throw new Error('A customer account is required for this tool.');
    if (!eventId) throw new Error('This event is unavailable to your account.');
    let event: EventModel;
    try {
      event = await firstValueFrom(this.events.getEvent(eventId));
    } catch {
      throw new Error('This event is unavailable to your account.');
    }
    const role = event && String(event.id) === String(eventId) ? getEventRole({ ...event, team: Array.isArray(event.team) ? event.team : [] }, user.id) : null;
    if (!role) throw new Error('This event is unavailable to your account.');
    return { event: { ...event, team: Array.isArray(event.team) ? event.team : [], tasks: Array.isArray(event.tasks) ? event.tasks : [], schedule: Array.isArray(event.schedule) ? event.schedule : [], requirements: Array.isArray(event.requirements) ? event.requirements : [] }, role, userId: user.id };
  }

  /** The saved records the review is built from. A group that cannot be read is named in `unavailable`, never counted as empty. */
  async reviewInput(open: OpenEvent): Promise<ReviewInput> {
    const { event } = open;
    const today = formatEventDate(new Date());
    if (open.role !== 'owner') {
      return { event, records: [], ledger: null, today, unavailable: ['bookings, orders, rentals, payments and the budget ledger (only the event owner can see them)'] };
    }
    const unavailable: string[] = [];
    const attempt = async <T>(group: string, work: () => Promise<T>, fallback: T): Promise<T> => {
      try { return await work(); } catch { unavailable.push(group); return fallback; }
    };
    const [orders, rentals, bookings, requests] = await Promise.all([
      attempt('orders', () => this.orders.getByEvent(event.id), []),
      attempt('rentals', () => this.rentals.getByEvent(event.id), []),
      attempt('bookings', () => this.bookings.getByEvent(event.id), []),
      attempt('quotations', () => firstValueFrom(this.quotes.list(event.id, event.userId)), []),
    ]);
    // only the owner's own records: the lists are filtered by event id, so the owner is checked here as well
    const mine = <T extends { customerId?: string }>(rows: readonly T[]): T[] => rows.filter((r) => !r.customerId || String(r.customerId) === String(event.userId));
    const o = mine(orders), r = mine(rentals), b = mine(bookings);
    const names = new Map<string, string>();
    await Promise.all([...new Set([...o, ...r, ...b].map((x) => String(x.companyId)).filter(Boolean))].map(async (id) => {
      const company = await this.companies.findBySlugOrId(id).catch(() => null);
      names.set(id, company?.name ?? `Company #${id}`);
    }));
    const pay = (p: PaymentLike | null | undefined): ReviewRecord['payment'] =>
      !p ? 'unpaid' : p.status === 'refunded' ? 'refunded' : ['paid', 'partially_refunded'].includes(p.status) ? 'paid' : 'unpaid';
    const records: ReviewRecord[] = [
      ...b.map((x) => ({ kind: 'booking' as const, label: x.serviceSnapshot?.name || `Booking ${x.bookingNumber}`, status: x.status, supplier: names.get(String(x.companyId)) ?? '', payment: pay(x.payment as PaymentLike | null), amountJod: x.pricing?.currency === 'JOD' ? x.pricing.total : null })),
      ...o.map((x) => ({ kind: 'order' as const, label: `Order ${x.orderNumber}`, status: x.status, supplier: names.get(String(x.companyId)) ?? '', payment: pay(x.payment as PaymentLike | null), amountJod: null })),
      ...r.map((x) => ({ kind: 'rental' as const, label: `Rental ${x.rentalNumber}`, status: x.status, supplier: names.get(String(x.companyId)) ?? '', payment: pay(x.payment as PaymentLike | null), amountJod: null })),
    ];
    let ledger: ReviewInput['ledger'] = null;
    if (!unavailable.length) {
      try {
        const l = buildBudgetLedger({
          budgetJod: event.budget.total,
          orders: o.map((x) => ({ label: `Order ${x.orderNumber}`, status: x.status, payment: x.payment as never, rfqId: x.rfqId ?? null, acceptedQuoteId: x.acceptedQuoteId ?? null })),
          rentals: r.map((x) => ({ label: `Rental ${x.rentalNumber}`, status: x.status, payment: x.payment as never, pricing: x.pricing ?? null, rfqId: x.rfqId ?? null, acceptedQuoteId: x.acceptedQuoteId ?? null })),
          bookings: b.map((x) => ({ label: x.serviceSnapshot?.name || `Booking ${x.bookingNumber}`, status: x.status, pricing: x.pricing, payment: x.payment ?? null, rfqId: x.rfqId ?? null, acceptedQuoteId: x.acceptedQuoteId ?? null })),
          acceptedQuotes: requests.filter((q) => q.status === 'awarded' && q.acceptedQuoteId).flatMap((q) => {
            const accepted = q.quotes.find((x) => x.id === q.acceptedQuoteId);
            return accepted ? [{ label: `Quotation ${accepted.id}`, currency: accepted.currency, items: accepted.items, deliveryFee: accepted.deliveryFee, rfqId: String(q.id), quoteId: accepted.id }] : [];
          }),
        });
        ledger = { paid: l.paid, confirmed: l.confirmed, quoted: l.quoted, estimated: l.estimated, remaining: l.remaining, depositHeld: l.deposit.held };
        if (l.unknown.length) unavailable.push(`amounts of ${l.unknown.length} record(s) (other currency or no price)`);
      } catch {
        unavailable.push('budget ledger');
      }
    }
    return { event, records, ledger, today, unavailable };
  }

  /** The team messages of this event, for a member only. */
  async teamMessages(eventId: string) {
    const open = await this.open(eventId);
    const rows = await firstValueFrom(this.comments.getComments('event', open.event.id));
    return rows.filter((c) => c.targetType === 'event' && String(c.targetId) === String(open.event.id) && c.status === 'published');
  }

  /**
   * Saves a CONFIRMED team plan. The caller shows the preview and gets the customer's yes first. Here the event is read again, the role
   * is checked again, the draft is validated against the fresh roster, and only then is anything written. Returns what was done.
   */
  async applyTeamPlan(eventId: string, draft: TeamPlanDraft, options: { saveTasks: boolean; sendMessage: boolean }): Promise<PlanSaveOutcome> {
    const open = await this.open(eventId);
    const allowed = planPermissions(open.role);
    const today = formatEventDate(new Date());
    if (options.saveTasks && !allowed.tasks) throw new Error('Only the event owner or an editor can add tasks.');
    if (options.sendMessage && !allowed.message) throw new Error('Only members of the event team can send messages.');
    if (!options.saveTasks && !options.sendMessage) throw new Error('Nothing is selected to save.');
    const check = checkDraft(open.event, options.saveTasks ? draft : { ...draft, tasks: [] }, today);
    if (options.saveTasks && !check.ok) throw new Error('The draft no longer fits the event (for example someone left the team or a date changed). Review the marked tasks.');
    if (options.sendMessage && (check.message || !draft.message.trim())) throw new Error(check.message || 'Write a message first, or turn the message off.');

    const warnings: string[] = [];
    let saved = open.event;
    let notified = 0;
    if (options.saveTasks) {
      const added = toEventTasks(draft);
      saved = await firstValueFrom(this.events.updateEvent({ ...open.event, tasks: [...open.event.tasks, ...added] }));
      for (const t of added) {
        if (!t.assigneeUserId || t.assigneeUserId === open.userId) continue;
        const ok = await this.notifications.notifyUser(t.assigneeUserId, 'event_updated', 'New task for you',
          `${t.title} (${saved.name})${t.dueDate ? ', due ' + t.dueDate : ''}.`, `/events/${encodeURIComponent(saved.id)}`, { type: 'event', refId: saved.id }).catch(() => false);
        if (ok) notified++;
        else warnings.push(`${t.title}: the assignee could not be notified.`);
      }
    }
    let messageSent = false;
    if (options.sendMessage) {
      const user = this.auth.user();
      try {
        await firstValueFrom(this.comments.createComment({
          targetType: 'event', targetId: open.event.id, userId: open.userId, authorName: user?.name || 'Team member', authorRole: open.role,
          parentId: null, body: draft.message.trim(), reactions: { like: [], love: [] }, status: 'published', createdAt: new Date().toISOString(), editedAt: null,
        }));
        messageSent = true;
      } catch {
        warnings.push('The message was not sent. The tasks were saved; you can send it again.');
      }
    }
    return { event: saved, savedTasks: options.saveTasks ? draft.tasks.length : 0, messageSent, notified, warnings };
  }
}
