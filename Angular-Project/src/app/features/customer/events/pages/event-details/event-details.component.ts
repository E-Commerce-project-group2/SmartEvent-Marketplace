import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { EVENT_BUDGET_CATEGORIES, exceedsPlannedBudget, formatEventTime, getEventRole, isValidEventDate, isValidEventTimeRange } from '../../event.helpers';
import type { EventBudget, EventModel, EventRequirement, EventRequirementLink, EventScheduleItem } from '../../models/event.model';
import type { ScheduleProposal } from '../../components/event-schedule-generator/event-schedule-generator.component';
import { EVENT_LINKS_SOURCE } from '../../services/event-links';
import type { EventLinks } from '../../services/event-links';
import { EventService } from '../../services/event.service';

interface ChecklistOption {
  key: string;
  link: EventRequirementLink;
  label: string;
}

@Component({
  selector: 'app-event-details',
  standalone: false,
  templateUrl: './event-details.component.html',
  styleUrls: ['./event-details.component.css', './event-schedule.css', './event-checklist.css', './event-records.css', '../event-page-theme.css'],
})
export class EventDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly eventService = inject(EventService);
  private readonly notifications = inject(NotificationService);

  private readonly linksSource = inject(EVENT_LINKS_SOURCE, { optional: true });

  readonly formatEventTime = formatEventTime;
  readonly budgetCategories = EVENT_BUDGET_CATEGORIES;
  readonly exceedsPlannedBudget = exceedsPlannedBudget;
  budgetDraft: EventBudget | null = null;
  allocationCategory = '';
  allocationAmount: number | null = null;
  budgetPlannerOpen = false;
  budgetSaving = false;
  budgetError = '';
  budgetSaved = false;

  readonly scheduleKinds: EventScheduleItem['kind'][] = ['session', 'break', 'other'];
  scheduleDraft: EventScheduleItem[] | null = null;
  scheduleEditor: EventScheduleItem | null = null;
  scheduleGeneratorOpen = false;
  private scheduleWindow: Pick<ScheduleProposal, 'start' | 'end'> | null = null;
  scheduleSaving = false;
  scheduleError = '';
  scheduleSaved = false;

  links: EventLinks | null = null;
  readonly recordsPerPage = 3;
  productPage = 0;
  servicePage = 0;
  checklistDraft: EventRequirement | null = null;
  checklistLink = '';
  checklistSaving = false;
  checklistError = '';

  get requirements(): EventRequirement[] {
    return this.event?.requirements ?? [];
  }

  get checklistOptions(): ChecklistOption[] {
    const groups = [
      { type: 'order', records: this.links?.orders ?? [] },
      { type: 'rental', records: this.links?.rentals ?? [] },
      { type: 'booking', records: this.links?.bookings ?? [] },
    ] as const;
    return groups.flatMap(({ type, records }) => records
      .filter(record => !['cancelled', 'canceled', 'rejected', 'declined'].includes(record.status.toLowerCase()))
      .map(record => ({
        key: type + ':' + record.id,
        link: { type, refId: record.id },
        label: [record.name, record.items?.map(item => item.name).join(', ')].filter(Boolean).join(' · '),
      })));
  }

  get linkedRequirementCount(): number {
    const validKeys = new Set(this.checklistOptions.map(option => option.key));
    return this.requirements.filter(item => item.linked && validKeys.has(this.requirementLinkKey(item.linked))).length;
  }

  requirementLinkKey(link?: EventRequirementLink | null): string {
    return link ? link.type + ':' + link.refId : '';
  }

  checklistRecord(link: EventRequirementLink | null | undefined, options: ChecklistOption[]): ChecklistOption | undefined {
    return options.find(option => option.key === this.requirementLinkKey(link));
  }

  editRequirement(item?: EventRequirement): void {
    if (this.eventRole !== 'owner' || this.savingEvent) return;
    this.checklistError = '';
    this.checklistLink = this.requirementLinkKey(item?.linked);
    this.checklistDraft = item ? { ...item } : {
      id: '', label: '', quantity: 1, category: '', notes: '', status: 'open',
    };
  }

  async saveRequirement(remove = false): Promise<void> {
    const draft = this.checklistDraft;
    const eventId = this.event?.id;
    const user = this.auth.user();
    if (!draft || !eventId || user?.role !== 'customer' || this.eventRole !== 'owner' || this.savingEvent) return;
    const label = draft.label.trim();
    if (!remove && (!label || label.length > 120 || !Number.isSafeInteger(draft.quantity) || draft.quantity < 1)) {
      this.checklistError = 'Enter an item name and a whole quantity of at least 1.';
      return;
    }

    this.checklistError = '';
    this.checklistSaving = true;
    try {
      const latest = await firstValueFrom(this.eventService.getEvent(eventId));
      if (latest.id !== eventId || getEventRole(latest, user.id) !== 'owner' || this.auth.user()?.id !== user.id) {
        this.checklistError = 'Only the event owner can change this checklist.';
        return;
      }
      const requirements = latest.requirements ?? [];
      const existing = requirements.find(item => item.id === draft.id);
      if (draft.id && !existing) {
        this.checklistError = 'This checklist item was removed. Refresh the event and try again.';
        return;
      }
      let next = requirements.filter(item => item.id !== draft.id);
      if (!remove) {
        let linked: EventRequirementLink | null = null;
        if (this.checklistLink) {
          const records = this.linksSource ? await firstValueFrom(this.linksSource.getByEvent(eventId)) : null;
          this.links = records;
          const choice = this.checklistOptions.find(option => option.key === this.checklistLink);
          if (!choice) {
            this.checklistError = 'Choose an available purchase, rental or booking from this event.';
            return;
          }
          linked = choice.link;
        }
        const item: EventRequirement = {
          ...draft, id: draft.id || crypto.randomUUID(), label, linked,
          status: existing?.status === 'done' && this.requirementLinkKey(existing.linked) === this.requirementLinkKey(linked)
            ? 'done' : linked ? 'linked' : 'open',
        };
        next = existing ? requirements.map(row => row.id === item.id ? item : row) : [...requirements, item];
      }
      if (this.auth.user()?.id !== user.id || this.event?.id !== eventId) return;
      this.event = await firstValueFrom(this.eventService.updateEvent({ ...latest, requirements: next }));
      this.checklistDraft = null;
    } catch {
      this.checklistError = 'Could not save the checklist. Please try again.';
    } finally {
      this.checklistSaving = false;
    }
  }

  get bookedVenueAddress(): string | undefined {
    const venues = this.links?.bookings.filter(booking => booking.venueAddress) ?? [];
    return venues.find(booking => booking.id === this.event?.venue.bookingId)?.venueAddress
      ?? (venues.length === 1 ? venues[0].venueAddress : undefined);
  }
  linksLoading = false;
  linksError = '';

  event: EventModel | null = null;
  eventRole: ReturnType<typeof getEventRole> = null;

  get attentionEvent(): EventModel | null {
    return this.event && { ...this.event, requirements: [], tasks: [] };
  }

  get canEdit(): boolean {
    return this.eventRole === 'owner' || this.eventRole === 'editor';
  }
  loading = false;
  errorMessage = '';
  canRetry = false;

  get savingEvent(): boolean {
    return this.budgetSaving || this.scheduleSaving || this.checklistSaving;
  }

  /** In-page section links: Router navigation keeps the app loaded (no full reload) and the section is scrolled into view. */
  get activeSection(): string | null { return this.route.snapshot.fragment; }

  scrollToSection(id: string): void {
    setTimeout(() => globalThis.document?.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  ngOnInit(): void {
    this.loadEvent();
  }

  loadEvent(): void {
    const user = this.auth.user();
    const id = this.route.snapshot.paramMap.get('id');
    this.event = null;
    this.eventRole = null;
    this.checklistDraft = null;
    this.checklistError = '';
    this.budgetDraft = null;
    this.budgetPlannerOpen = false;
    this.scheduleDraft = null;
    this.scheduleEditor = null;
    this.scheduleError = '';
    this.scheduleSaved = false;
    this.budgetError = '';
    this.budgetSaved = false;
    this.links = null;
    this.linksError = '';
    this.errorMessage = '';
    this.canRetry = false;

    if (user?.role !== 'customer') {
      this.errorMessage = 'A customer account is required to view event details.';
      return;
    }

    if (!id) {
      this.errorMessage = 'Event not found.';
      return;
    }

    this.loading = true;
    this.eventService.getEvent(id).subscribe({
      next: (event) => {
        this.loading = false;
        const role = getEventRole(event, user.id);
        if (!role) {
          this.errorMessage = 'Event not found.';
          return;
        }
        this.event = event;
        this.eventRole = role;
        this.loadLinks(event.id);
        if (this.activeSection === 'event-budget-ledger') this.scrollToSection('event-budget-ledger');
      },
      error: (error) => {
        this.loading = false;
        this.canRetry = error.status !== 404;
        this.errorMessage = this.canRetry ? 'Could not load the event. Please try again.' : 'Event not found.';
      },
    });
  }

  get actualSpent(): number | null {
    if (!this.links) return null;

    const records = [...this.links.orders, ...this.links.rentals, ...this.links.bookings];
    let total = 0;

    for (const record of records) {
      if (record.spendJod === undefined || !Number.isFinite(record.spendJod)) return null;
      total += record.spendJod;
    }

    return Math.round(total * 1000) / 1000;
  }

  get budgetDifference(): number | null {
    const spent = this.actualSpent;
    if (!this.event || spent === null) return null;

    return Math.round((this.event.budget.total - spent) * 1000) / 1000;
  }

  get suppliers(): { id: string; name: string }[] {
    if (!this.links) return [];

    const suppliers: { id: string; name: string }[] = [];
    const records = [...this.links.orders, ...this.links.rentals, ...this.links.bookings];
    for (const record of records) {
      const supplier = record.supplier;
      if (supplier && !suppliers.some((item) => item.id === supplier.id)) {
        suppliers.push(supplier);
      }
    }

    return suppliers;
  }

  editBudget(budget: EventBudget): void {
    this.budgetError = '';
    this.budgetSaved = false;
    this.resetAllocationEditor();
    this.budgetDraft = { ...budget, allocations: budget.allocations.map((item) => ({ ...item })) };
  }

  resetAllocationEditor(): void {
    this.allocationCategory = '';
    this.allocationAmount = null;
  }

  selectAllocation(category: string, draft: EventBudget): void {
    this.allocationCategory = category;
    this.allocationAmount = draft.allocations.find(item => item.category === category)?.planned ?? null;
    this.budgetError = '';
  }

  applyAllocation(draft: EventBudget): boolean {
    const category = this.allocationCategory;
    const planned = this.allocationAmount;
    if (!category || planned === null || !Number.isFinite(planned) || planned < 0) {
      this.budgetError = 'Select a category and enter a valid planned amount.';
      return false;
    }

    const existing = draft.allocations.find(item => item.category === category);
    if (existing) existing.planned = planned;
    else draft.allocations.push({ category, planned });
    this.resetAllocationEditor();
    this.budgetError = '';
    return true;
  }

  removeAllocation(index: number, draft: EventBudget): void {
    if (draft.allocations[index].category === this.allocationCategory) this.resetAllocationEditor();
    draft.allocations.splice(index, 1);
    this.budgetError = '';
  }

  reviewBudgetPlan(budget: EventBudget): void {
    if (!this.event || this.savingEvent || !this.canEdit || this.budgetDraft) return;
    this.budgetPlannerOpen = false;
    this.editBudget(budget);
  }

  saveBudget(form: NgForm, draft: EventBudget): void {
    if (this.savingEvent || !this.event || !this.canEdit) return;

    this.budgetError = '';
    if ((this.allocationCategory || this.allocationAmount !== null) && !this.applyAllocation(draft)) return;
    if (form.invalid || !Number.isFinite(draft.total) || draft.total < 0 ||
        draft.allocations.some((item) => !item.category.trim() ||
          !Number.isFinite(item.planned) || item.planned < 0)) {
      this.budgetError = 'Enter a budget and a valid planned amount for each category.';
      return;
    }

    if (exceedsPlannedBudget(draft)) {
      this.budgetError = 'The category allocations cannot exceed the planned total.';
      return;
    }

    this.budgetSaving = true;
    this.eventService.updateEvent({ ...this.event, budget: draft }).subscribe({
      next: (event) => {
        this.event = event;
        this.budgetDraft = null;
        this.budgetPlannerOpen = false;
        this.budgetSaving = false;
        this.budgetSaved = true;
      },
      error: () => {
        this.budgetSaving = false;
        this.budgetError = 'Could not save the budget. Please try again.';
      },
    });
  }

  editSchedule(schedule: EventScheduleItem[]): void {
    this.scheduleGeneratorOpen = false;
    this.scheduleWindow = null;
    this.scheduleError = '';
    this.scheduleSaved = false;
    this.scheduleEditor = null;
    this.scheduleDraft = schedule.map((item) => ({ ...item }));
  }

  reviewSchedule(proposal: ScheduleProposal): void {
    if (!this.event || !this.canEdit || this.savingEvent || this.scheduleDraft) return;
    this.editSchedule(proposal.items);
    this.scheduleWindow = { start: proposal.start, end: proposal.end };
  }

  allocatedBudget(budget: EventBudget): number {
    return budget.allocations.reduce((total, allocation) => total + Math.round(allocation.planned * 1000), 0) / 1000;
  }

  unallocatedBudget(budget: EventBudget): number {
    return Math.round(((budget.total ?? 0) - this.allocatedBudget(budget)) * 1000) / 1000;
  }

  get scheduleBounds(): { start: string; end: string } {
    return this.scheduleWindow ?? { start: this.event?.startTime ?? '', end: this.event?.endTime ?? '' };
  }

  openScheduleTimes(draft: EventScheduleItem[]): { start: string; end: string }[] {
    const { start, end } = this.scheduleBounds;
    if (!isValidEventTimeRange(start, end)) return [];
    const reserved = draft.filter(item => isValidEventTimeRange(item.start, item.end))
      .sort((first, second) => first.start.localeCompare(second.start));
    const slots: { start: string; end: string }[] = [];
    let cursor = start;

    for (const item of reserved) {
      if (item.end <= cursor || item.start >= end) continue;
      if (item.start > cursor) slots.push({ start: cursor, end: item.start });
      cursor = item.end;
    }

    if (cursor < end) slots.push({ start: cursor, end });
    return slots;
  }

  get scheduleTimeline(): { id: string; start: string; end: string; item: EventScheduleItem | null }[] {
    const schedule = this.event?.schedule ?? [];
    if (!schedule.length) return [];
    return [
      ...schedule.map(item => ({ id: item.id, start: item.start, end: item.end, item })),
      ...this.openScheduleTimes(schedule).map(slot => ({ ...slot, id: 'free-' + slot.start, item: null })),
    ].sort((first, second) => first.start.localeCompare(second.start));
  }

  addScheduleItem(draft: EventScheduleItem[], start = this.openScheduleTimes(draft)[0]?.start ?? ''): void {
    if (this.scheduleEditor) return;
    this.scheduleError = '';
    this.scheduleEditor = { id: crypto.randomUUID(), title: '', speaker: '', kind: 'session', start, end: '' };
  }

  selectScheduleItem(item: EventScheduleItem): void {
    if (this.scheduleEditor) return;
    this.scheduleError = '';
    this.scheduleEditor = { ...item };
  }

  applyScheduleItem(draft: EventScheduleItem[]): boolean {
    const item = this.scheduleEditor;
    if (!item) return true;
    const schedule = [...draft.filter(entry => entry.id !== item.id), item];
    this.scheduleError = this.checkSchedule(schedule);
    if (this.scheduleError) return false;
    draft.splice(0, draft.length, ...schedule.sort((first, second) => first.start.localeCompare(second.start)));
    this.scheduleEditor = null;
    return true;
  }

  private checkSchedule(draft: EventScheduleItem[]): string {
    if (draft.some(item => !item.title.trim() || !this.scheduleKinds.includes(item.kind) ||
        !isValidEventTimeRange(item.start, item.end))) {
      return 'Enter a title and an end time after the start time for every schedule item.';
    }

    const event = this.event;
    if (!event || draft.some(item => item.start < event.startTime || item.end > event.endTime)) {
      return 'Schedule items must be within the event start and end times.';
    }

    const window = this.scheduleWindow;
    if (window && draft.some(item => item.start < window.start || item.end > window.end)) {
      return 'Schedule items must fit within the checked venue hours.';
    }

    const ordered = [...draft].sort((first, second) => first.start.localeCompare(second.start));
    return ordered.some((item, index) => index > 0 && item.start < ordered[index - 1].end)
      ? 'Schedule items cannot overlap. Back-to-back items are allowed.' : '';
  }

  saveSchedule(draft: EventScheduleItem[]): void {
    const event = this.event;
    if (!event || this.savingEvent || !this.canEdit) return;
    if (!this.applyScheduleItem(draft)) return;
    this.scheduleError = this.checkSchedule(draft);
    if (this.scheduleError) return;

    const schedule = draft.map(item => ({ ...item, title: item.title.trim(), speaker: item.speaker.trim() }))
      .sort((first, second) => first.start.localeCompare(second.start));

    this.scheduleSaving = true;
    this.eventService.updateEvent({ ...event, schedule }).subscribe({
      next: (updatedEvent) => {
        this.event = updatedEvent;
        this.scheduleDraft = null;
        this.scheduleSaving = false;
        this.scheduleSaved = true;
        this.tellTeamScheduleChanged(updatedEvent);
      },
      error: () => {
        this.scheduleSaving = false;
        this.scheduleError = 'Could not save the schedule. Please try again.';
      },
    });
  }

  /** AIF-28: everyone else in the event team hears that the schedule changed. */
  private tellTeamScheduleChanged(event: EventModel): void {
    const me = this.auth.user()?.id;
    const people = new Set([event.userId, ...(event.team ?? []).map((m) => m.userId)]);
    for (const userId of people) {
      if (userId === me) continue;
      void this.notifications.notifyUser(userId, 'event_updated', 'Schedule changed', `${event.name}: the event schedule was changed.`,
        `/events/${encodeURIComponent(event.id)}`, { type: 'event', refId: event.id }).catch(() => false);
    }
  }

  get linkedProducts() {
    return [
      ...(this.links?.orders ?? []).map(order => ({ key: 'order-' + order.id, order, rental: null })),
      ...(this.links?.rentals ?? []).map(rental => ({ key: 'rental-' + rental.id, order: null, rental })),
    ];
  }

  loadLinks(eventId: string): void {
    this.productPage = 0;
    this.servicePage = 0;
    if (!this.linksSource) return;

    this.links = null;
    this.linksLoading = true;
    this.linksError = '';
    this.linksSource.getByEvent(eventId).subscribe({
      next: (links) => {
        this.links = links;
        this.linksLoading = false;
      },
      error: () => {
        this.linksError = 'Could not load linked orders, rentals and bookings.';
        this.linksLoading = false;
      },
    });
  }
}
