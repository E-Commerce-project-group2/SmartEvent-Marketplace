import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { UserService } from '../../../../../core/data/user.service';
import { EVENT_BUDGET_CATEGORIES, exceedsPlannedBudget, getEventRole, isValidEventDate, isValidEventTimeRange } from '../../event.helpers';
import type { EventBudget, EventModel, EventScheduleItem, EventTask, EventTeamMember } from '../../models/event.model';
import type { ScheduleProposal } from '../../components/event-schedule-generator/event-schedule-generator.component';
import { EVENT_LINKS_SOURCE } from '../../services/event-links';
import type { EventLinks } from '../../services/event-links';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-details',
  standalone: false,
  templateUrl: './event-details.component.html',
  styleUrls: ['./event-details.component.css'],
})
export class EventDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly notifications = inject(NotificationService);
  private readonly eventService = inject(EventService);

  private readonly linksSource = inject(EVENT_LINKS_SOURCE, { optional: true });

  readonly budgetCategories = EVENT_BUDGET_CATEGORIES;
  readonly exceedsPlannedBudget = exceedsPlannedBudget;
  budgetDraft: EventBudget | null = null;
  budgetPlannerOpen = false;
  budgetSaving = false;
  budgetError = '';
  budgetSaved = false;

  readonly scheduleKinds: EventScheduleItem['kind'][] = ['session', 'break', 'other'];
  scheduleDraft: EventScheduleItem[] | null = null;
  scheduleGeneratorOpen = false;
  private scheduleWindow: Pick<ScheduleProposal, 'start' | 'end'> | null = null;
  scheduleSaving = false;
  scheduleError = '';
  scheduleSaved = false;

  tasksDraft: EventTask[] | null = null;
  tasksSaving = false;
  tasksError = '';
  tasksSaved = false;

  links: EventLinks | null = null;

  get bookedVenueAddress(): string | undefined {
    const venues = this.links?.bookings.filter(booking => booking.venueAddress) ?? [];
    return venues.find(booking => booking.id === this.event?.venue.bookingId)?.venueAddress
      ?? (venues.length === 1 ? venues[0].venueAddress : undefined);
  }
  linksLoading = false;
  linksError = '';

  event: EventModel | null = null;
  eventRole: EventTeamMember['role'] | null = null;
  inviteEmail = '';
  inviteRole: 'editor' | 'viewer' = 'viewer';
  teamSaving = false;
  teamError = '';
  teamMessage = '';

  get canEdit(): boolean {
    return this.eventRole === 'owner' || this.eventRole === 'editor';
  }
  loading = false;
  errorMessage = '';
  canRetry = false;

  get savingEvent(): boolean {
    return this.budgetSaving || this.scheduleSaving || this.tasksSaving || this.teamSaving;
  }

  get assigneeIds(): string[] {
    if (!this.event) return [];
    return [...new Set([this.event.userId, ...this.event.team.map((member) => member.userId)])];
  }

  assigneeName(userId: string): string {
    const user = this.auth.user();
    return user?.id === userId ? user.name || 'You' : 'User ' + userId;
  }

  /** In-page section links: Router navigation keeps the app loaded (no full reload) and the section is scrolled into view. */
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
    this.budgetDraft = null;
    this.budgetPlannerOpen = false;
    this.scheduleDraft = null;
    this.tasksDraft = null;
    this.tasksError = '';
    this.tasksSaved = false;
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
      },
      error: (error) => {
        this.loading = false;
        this.canRetry = error.status !== 404;
        this.errorMessage = this.canRetry ? 'Could not load the event. Please try again.' : 'Event not found.';
      },
    });
  }

  get readiness(): { completed: number; total: number; percent: number } {
    const requirements = this.event?.requirements ?? [];
    const tasks = this.event?.tasks ?? [];
    const total = requirements.length + tasks.length;
    const completed = requirements.filter(item => item.status === 'done').length
      + tasks.filter(task => task.status === 'done').length;
    const percent = total ? Math.round(completed * 100 / total) : 0;
    return { completed, total, percent: completed < total ? Math.min(99, percent) : percent };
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
    this.budgetDraft = { ...budget, allocations: budget.allocations.map((item) => ({ ...item })) };
  }

  reviewBudgetPlan(budget: EventBudget): void {
    if (!this.event || this.savingEvent || !this.canEdit || this.budgetDraft) return;
    this.budgetPlannerOpen = false;
    this.editBudget(budget);
  }

  saveBudget(form: NgForm, draft: EventBudget): void {
    if (this.savingEvent || !this.event || !this.canEdit) return;

    this.budgetError = '';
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
    this.scheduleDraft = schedule.map((item) => ({ ...item }));
  }

  reviewSchedule(proposal: ScheduleProposal): void {
    if (!this.event || !this.canEdit || this.savingEvent || this.scheduleDraft) return;
    this.editSchedule(proposal.items);
    this.scheduleWindow = { start: proposal.start, end: proposal.end };
  }

  addScheduleItem(draft: EventScheduleItem[]): void {
    draft.push({ id: crypto.randomUUID(), title: '', speaker: '', kind: 'session', start: '', end: '' });
  }

  saveSchedule(form: NgForm, draft: EventScheduleItem[]): void {
    if (!this.event || this.savingEvent || !this.canEdit) return;

    this.scheduleError = '';
    if (form.invalid || draft.some((item) => !item.title.trim() ||
        !this.scheduleKinds.includes(item.kind) || !isValidEventTimeRange(item.start, item.end))) {
      this.scheduleError = 'Enter a title and an end time after the start time for every schedule item.';
      return;
    }

    const event = this.event;
    if (draft.some((item) => item.start < event.startTime || item.end > event.endTime)) {
      this.scheduleError = 'Schedule items must be within the event start and end times.';
      return;
    }

    const window = this.scheduleWindow;
    if (window && draft.some(item => item.start < window.start || item.end > window.end)) {
      this.scheduleError = 'Schedule items must fit within the checked venue hours.';
      return;
    }

    const schedule = draft.map((item) => ({
      ...item,
      title: item.title.trim(),
      speaker: item.speaker.trim(),
    })).sort((first, second) => first.start.localeCompare(second.start));

    if (schedule.some((item, index) => index > 0 && item.start < schedule[index - 1].end)) {
      this.scheduleError = 'Schedule items cannot overlap. Back-to-back items are allowed.';
      return;
    }

    this.scheduleSaving = true;
    this.eventService.updateEvent({ ...event, schedule }).subscribe({
      next: (updatedEvent) => {
        this.event = updatedEvent;
        this.scheduleDraft = null;
        this.scheduleSaving = false;
        this.scheduleSaved = true;
      },
      error: () => {
        this.scheduleSaving = false;
        this.scheduleError = 'Could not save the schedule. Please try again.';
      },
    });
  }

  editTasks(tasks: EventTask[]): void {
    this.tasksError = '';
    this.tasksSaved = false;
    this.tasksDraft = tasks.map((task) => ({ ...task }));
  }

  addTask(draft: EventTask[]): void {
    draft.push({
      id: crypto.randomUUID(),
      title: '',
      assigneeUserId: '',
      dueDate: '',
      status: 'open',
    });
  }

  saveTasks(form: NgForm, draft: EventTask[]): void {
    if (!this.event || this.savingEvent || !this.canEdit) return;

    this.tasksError = '';
    const assigneeIds = this.assigneeIds;
    if (form.invalid || draft.some((task) =>
      !task.title.trim() || !assigneeIds.includes(task.assigneeUserId) ||
      !isValidEventDate(task.dueDate) || (task.status !== 'open' && task.status !== 'done'))) {
      this.tasksError = 'Enter a title, valid due date, status and assignee from this event for every task.';
      return;
    }

    this.tasksSaving = true;
    const tasks = draft.map((task) => ({ ...task, title: task.title.trim() }));
    this.eventService.updateEvent({ ...this.event, tasks }).subscribe({
      next: (event) => {
        this.event = event;
        this.tasksDraft = null;
        this.tasksSaving = false;
        this.tasksSaved = true;
      },
      error: () => {
        this.tasksSaving = false;
        this.tasksError = 'Could not save the tasks. Please try again.';
      },
    });
  }

  async inviteCollaborator(form: NgForm): Promise<void> {
    const event = this.event;
    if (!event || this.eventRole !== 'owner' || this.savingEvent) return;

    this.teamError = '';
    this.teamMessage = '';
    const email = this.inviteEmail.trim();
    const role = this.inviteRole;
    if (form.invalid || !email || (role !== 'editor' && role !== 'viewer')) {
      this.teamError = 'Enter a valid email and select a role.';
      return;
    }

    this.teamSaving = true;
    try {
      const user = await this.users.findByEmail(email);
      if (!user || user.role !== 'customer' || user.status !== 'active') {
        this.teamError = 'No active customer was found with that email.';
        this.teamSaving = false;
        return;
      }
      if (user.id === event.userId || event.team.some((member) => member.userId === user.id)) {
        this.teamError = 'This person is already part of the event.';
        this.teamSaving = false;
        return;
      }
      this.saveTeam([...event.team, { userId: user.id, role }], 'Collaborator added.', user.id);
    } catch {
      this.teamSaving = false;
      this.teamError = 'Could not look up that email. Please try again.';
    }
  }

  changeCollaboratorRole(userId: string, role: 'editor' | 'viewer'): void {
    if (!this.event || this.eventRole !== 'owner' || this.savingEvent || userId === this.event.userId ||
        !this.event.team.some((member) => member.userId === userId) ||
        (role !== 'editor' && role !== 'viewer')) return;

    const team = this.event.team.map((member) => member.userId === userId ? { ...member, role } : member);
    this.saveTeam(team, 'Role updated.');
  }

  private saveTeam(team: EventTeamMember[], message: string, invitedUserId?: string): void {
    if (!this.event) return;

    this.teamSaving = true;
    this.teamError = '';
    this.teamMessage = '';
    this.eventService.updateEvent({ ...this.event, team }).subscribe({
      next: async (savedEvent) => {
        this.event = savedEvent;
        this.inviteEmail = '';
        this.teamMessage = message;

        if (invitedUserId && savedEvent.team.some((member) => member.userId === invitedUserId)) {
          try {
            const sent = await this.notifications.notifyCollaboratorAdded(
              invitedUserId, savedEvent.id, savedEvent.name,
            );
            if (!sent) this.teamError = 'Collaborator added, but the invitation notification could not be saved.';
          } catch {
            this.teamError = 'Collaborator added, but the invitation notification could not be saved.';
          }
        }

        this.teamSaving = false;
      },
      error: () => {
        this.teamSaving = false;
        this.teamError = 'Could not save the team. Please try again.';
      },
    });
  }

  loadLinks(eventId: string): void {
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
