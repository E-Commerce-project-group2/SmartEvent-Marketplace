import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { EventService } from '../../features/customer/events/services/event.service';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { CartService } from '../services/cart.service';
import { compareQuotes, eventSuggestions, newEventProblem, requirementProblem } from './ai-workspace.rules';
import type { EventSuggestion, QuoteComparisonRow } from './ai-workspace.rules';
import { ServiceCartService } from './service-cart.service';
import type { ServiceLineInput } from './service-cart';

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());

export interface WriteOutcome { confirmed: boolean; message: string }

/**
 * What the assistant may do in the customer's workspace. Each method checks the signed-in account again (the assistant passes a user id
 * it was given, but the id must still be the signed-in customer), re-reads records and reports success only from the saved answer.
 */
@Injectable({ providedIn: 'root' })
export class AiWorkspaceService {
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly quotes = inject(QuoteRequestService);
  private readonly cart = inject(CartService);
  private readonly serviceCart = inject(ServiceCartService);
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);

  private customer(userId: string): void {
    const u = this.auth.user();
    if (!u || u.role !== 'customer' || u.id !== userId) throw new Error('Only the signed-in customer can do this.');
  }

  private async ownEvent(userId: string, eventId: string): Promise<EventModel> {
    const event = await firstValueFrom(this.events.getEvent(eventId));
    if (!event || event.userId !== userId) throw new Error('This event was not found in your account.');
    return event;
  }

  async suggestions(userId: string): Promise<EventSuggestion[]> {
    this.customer(userId);
    return eventSuggestions(await firstValueFrom(this.events.getEvents(userId)), userId, today());
  }

  /** The customer's events that can still take requirements (not completed or cancelled), for "add to my event" on AI cards. */
  async openEvents(userId: string): Promise<{ id: string; name: string; date: string }[]> {
    this.customer(userId);
    const events = await firstValueFrom(this.events.getEvents(userId));
    return events
      .filter((e) => e.userId === userId && e.status !== 'completed' && e.status !== 'cancelled')
      .map((e) => ({ id: e.id, name: e.name, date: e.date }));
  }

  /** AIF-13: replaces the schedule of the customer's own event with a reviewed AI proposal. Saved only on the customer's click. */
  async saveSchedule(userId: string, eventId: string, items: { start: string; end: string; title: string; speaker?: string; kind: string }[]): Promise<WriteOutcome> {
    this.customer(userId);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!items.length || items.length > 60) return { confirmed: false, message: 'The schedule must have between 1 and 60 items.' };
    if (items.some((i) => !time.test(i.start) || !time.test(i.end) || i.end <= i.start || !i.title.trim())) return { confirmed: false, message: 'Every item needs a title and a start time before its end time.' };
    const event = await this.ownEvent(userId, eventId);
    if (event.status === 'completed' || event.status === 'cancelled') return { confirmed: false, message: 'A completed or cancelled event cannot be changed.' };
    const schedule: EventModel['schedule'] = items.map((i) => ({
      id: globalThis.crypto.randomUUID(),
      start: i.start,
      end: i.end,
      title: i.title.trim().slice(0, 200),
      speaker: (i.speaker ?? '').trim().slice(0, 120),
      kind: i.kind === 'session' || i.kind === 'break' ? i.kind : 'other',
    }));
    const updated = await firstValueFrom(this.events.updateEvent({ ...event, schedule }));
    if (updated?.schedule?.length === schedule.length) {
      for (const member of event.team ?? []) {
        if (member.userId === userId) continue;
        void this.notifications.notifyUser(member.userId, 'event_updated', 'Schedule changed', `${event.name}: the event schedule was changed.`,
          `/events/${encodeURIComponent(event.id)}`, { type: 'event', refId: event.id }).catch(() => false);
      }
    }
    return updated?.schedule?.length === schedule.length
      ? { confirmed: true, message: `The schedule of "${event.name}" was saved (${schedule.length} items).` }
      : { confirmed: false, message: 'The schedule was not saved.' };
  }

  /** AIF-20: real facts about one of the customer's events, so the risk plan starts from what is actually booked and missing. */
  async eventFacts(userId: string, eventId: string): Promise<{ name: string; type: string; date: string; attendees: number; open: string[]; linked: string[]; scheduleItems: number }> {
    this.customer(userId);
    const e = await this.ownEvent(userId, eventId);
    return {
      name: e.name,
      type: e.type,
      date: e.date,
      attendees: e.attendees,
      open: e.requirements.filter((r) => r.status === 'open').map((r) => `${r.quantity} x ${r.label}`),
      linked: e.requirements.filter((r) => r.status !== 'open').map((r) => `${r.quantity} x ${r.label} (${r.linked?.type ?? 'arranged'})`),
      scheduleItems: e.schedule.length,
    };
  }

  async compareQuotations(userId: string, eventId: string): Promise<{ requestId: string; status: string; rows: QuoteComparisonRow[] }[]> {
    this.customer(userId);
    await this.ownEvent(userId, eventId);
    const requests = await firstValueFrom(this.quotes.list(eventId, userId));
    return requests.map((r) => ({ requestId: r.id, status: r.status, rows: compareQuotes(r, Date.now()) }));
  }

  async createEvent(userId: string, input: { name: string; type: string; date: string; attendees: number; budget: number }): Promise<WriteOutcome> {
    this.customer(userId);
    const problem = newEventProblem(input, today());
    if (problem) return { confirmed: false, message: problem };
    const body: Omit<EventModel, 'id'> = {
      userId, name: input.name.trim(), type: input.type as EventModel['type'], date: input.date, startTime: '', endTime: '', attendees: input.attendees,
      venue: { mode: 'undecided', bookingId: null, address: '' }, description: '', budget: { total: input.budget, currency: 'JOD', allocations: [] },
      requirements: [], schedule: [], tasks: [], team: [{ userId, role: 'owner' }], status: 'planning', createdAt: new Date().toISOString(),
    };
    const saved = await firstValueFrom(this.events.createEvent(body));
    return saved?.id ? { confirmed: true, message: `Event "${saved.name}" created (planning).` } : { confirmed: false, message: 'The event was not saved.' };
  }

  /** update_event: adds one requirement to the customer's own event (the AI-EVT-03 "save after confirmation" step). */
  async addRequirement(userId: string, eventId: string, r: { label: string; category: string; quantity: number; notes?: string }): Promise<WriteOutcome> {
    this.customer(userId);
    const problem = requirementProblem(r);
    if (problem) return { confirmed: false, message: problem };
    const event = await this.ownEvent(userId, eventId);
    if (event.status === 'completed' || event.status === 'cancelled') return { confirmed: false, message: 'A completed or cancelled event cannot be changed.' };
    const id = globalThis.crypto.randomUUID();
    const updated = await firstValueFrom(this.events.updateEvent({
      ...event, requirements: [...event.requirements, { id, label: r.label.trim(), category: r.category.trim() || 'Other', quantity: r.quantity, status: 'open', linked: null, notes: (r.notes ?? '').trim().slice(0, 300) }],
    }));
    return updated?.requirements?.some((x) => x.id === id)
      ? { confirmed: true, message: `${r.quantity} x ${r.label} added to "${event.name}".` }
      : { confirmed: false, message: 'The requirement was not saved.' };
  }

  async createRfq(userId: string, eventId: string, requirementIds: string[], supplierIds: string[], expiresAt: string): Promise<WriteOutcome> {
    this.customer(userId);
    const event = await this.ownEvent(userId, eventId);
    const items = event.requirements.filter((r) => requirementIds.includes(r.id) && !requirementProblem(r));
    if (!items.length || items.length !== new Set(requirementIds).size) return { confirmed: false, message: 'Choose requirements that exist on this event.' };
    if (!(Date.parse(expiresAt) > Date.now())) return { confirmed: false, message: 'The expiry must be in the future.' };
    const unique = [...new Set(supplierIds)];
    const statuses = await Promise.all(unique.map((id) => this.companies.getStatus(id)));
    if (!unique.length || statuses.some((s) => s !== 'approved')) return { confirmed: false, message: 'Every supplier must be an approved company.' };
    const saved = await firstValueFrom(this.quotes.create({
      eventId, customerId: userId, supplierIds: unique,
      items: items.map((r) => ({ itemId: r.id, name: r.label, quantity: r.quantity, unit: 'item', notes: r.notes || null })),
      status: 'open', acceptedQuoteId: null, createdAt: new Date().toISOString(), expiresAt: new Date(expiresAt).toISOString(), quotes: [],
    }));
    return saved?.id ? { confirmed: true, message: `Request for quotation sent to ${unique.length} supplier(s).` } : { confirmed: false, message: 'The request was not saved.' };
  }

  async updateCartLine(userId: string, lineId: string, quantity: number | null): Promise<WriteOutcome> {
    this.customer(userId);
    const cart = await this.cart.get(userId);
    if (!cart?.items.some((i) => i.lineId === lineId)) return { confirmed: false, message: 'That line is not in your cart.' };
    if (quantity === null) {
      const saved = await this.cart.remove(userId, lineId);
      return saved.items.some((i) => i.lineId === lineId) ? { confirmed: false, message: 'The line was not removed.' } : { confirmed: true, message: 'Removed from the cart.' };
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1) return { confirmed: false, message: 'The quantity must be a whole number of at least 1.' };
    const saved = await this.cart.setQuantity(userId, lineId, quantity);
    return saved.items.find((i) => i.lineId === lineId)?.quantity === quantity ? { confirmed: true, message: `Quantity set to ${quantity}.` } : { confirmed: false, message: 'The quantity was not saved.' };
  }

  /** create_booking_request: adds the service request to the cart (checked like the booking form); it is sent from the cart. */
  async requestBooking(userId: string, input: ServiceLineInput): Promise<WriteOutcome> {
    this.customer(userId);
    try {
      await this.serviceCart.add(input);
      return { confirmed: true, message: 'The booking request is in your cart. Open the cart and send it; the provider then confirms price and date.' };
    } catch (e) {
      return { confirmed: false, message: e instanceof Error ? e.message : 'The request was not added.' };
    }
  }
}
