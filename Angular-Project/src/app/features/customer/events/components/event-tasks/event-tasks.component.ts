import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { TranslateTextPipe } from '../../../../../core/i18n/i18n.pipes';
import { formatEventDate, getEventRole } from '../../event.helpers';
import type { EventModel, EventTask } from '../../models/event.model';
import { EventService } from '../../services/event.service';
import { MAX_TASK_TITLE, canManageTasks, canTickTask, everyone, sortTasks, taskProblem, taskProgress } from '../event-team/event-team.rules';

/**
 * AIF-25 / AIF-26: the event's task list with an assignee, a due date and a done tick, plus the progress of the plan.
 * Owners and editors add, assign and delete tasks; a viewer can tick only their own tasks. The assignee gets a notification.
 * Every save re-reads the event first. Browser-only checks: not server-side security.
 */
@Component({
  selector: 'app-event-tasks',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateTextPipe],
  template: `
    <section class="event-tasks" *ngIf="role">
      <h3>{{ 'Tasks' | tr }}</h3>
      <div *ngIf="progress.pct !== null" class="progress-line">
        <progress [value]="progress.done" [max]="progress.total" [attr.aria-label]="'Tasks done' | tr"></progress>
        <span>{{ progress.done }} / {{ progress.total }} {{ 'done' | tr }} ({{ progress.pct }}%)</span>
        <strong *ngIf="progress.overdue" class="late">{{ progress.overdue }} {{ 'overdue' | tr }}</strong>
      </div>
      <p *ngIf="!tasks.length" class="hint">{{ 'No tasks yet.' | tr }}</p>
      <ul class="tasks" *ngIf="tasks.length">
        <li *ngFor="let t of tasks; trackBy: byId" [class.done]="t.status === 'done'" [class.late]="isLate(t)">
          <input type="checkbox" [checked]="t.status === 'done'" [disabled]="busy || !canTick(t)"
            [attr.aria-label]="'Done' | tr" (change)="toggle(t)" />
          <span class="title" dir="auto">{{ t.title }}</span>
          <small>{{ assigneeName(t) | tr }}<ng-container *ngIf="t.dueDate"> · {{ 'Due' | tr }} {{ t.dueDate }}</ng-container></small>
          <button *ngIf="manage" type="button" class="link" (click)="remove(t)" [disabled]="busy">{{ 'Delete' | tr }}</button>
        </li>
      </ul>
      <form *ngIf="manage" (ngSubmit)="add()" novalidate class="add">
        <label>{{ 'New task' | tr }}
          <input name="taskTitle" [(ngModel)]="draft.title" [maxlength]="maxTitle" dir="auto" />
        </label>
        <label>{{ 'Assign to' | tr }}
          <select name="taskAssignee" [(ngModel)]="draft.assigneeUserId">
            <option value="">{{ 'Nobody yet' | tr }}</option>
            <option *ngFor="let m of members; trackBy: byUser" [value]="m.userId">{{ m.userId === userId ? ('You' | tr) : (m.name | tr) }}</option>
          </select>
        </label>
        <label>{{ 'Due date' | tr }}
          <input type="date" name="taskDue" [(ngModel)]="draft.dueDate" />
        </label>
        <button type="submit" class="btn btn-primary" [disabled]="busy || !draft.title.trim()">{{ 'Add task' | tr }}</button>
      </form>
      <p class="form-error" role="alert" *ngIf="error">{{ error | tr }}</p>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .event-tasks { display: grid; gap: var(--space-2); }
    h3 { margin: 0; font-size: 16px; }
    .progress-line { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
    progress { flex: 1; min-width: 140px; }
    .tasks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
    .tasks li { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; padding: var(--space-1) 0; border-bottom: 1px solid var(--border-color); }
    .tasks li .title { flex: 1; min-width: 140px; }
    .tasks li.done .title { text-decoration: line-through; color: var(--text-muted); }
    .late { color: var(--danger); }
    .add { display: flex; gap: var(--space-2); align-items: end; flex-wrap: wrap; }
    .hint { font-size: 12px; color: var(--text-muted); margin: 0; }
    small { color: var(--text-muted); }
    .link { background: none; border: 0; color: var(--primary); cursor: pointer; padding: 0; font-size: 12px; }
  `],
})
export class EventTasksComponent {
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly notifications = inject(NotificationService);

  @Input({ required: true }) event!: EventModel;
  @Output() readonly changed = new EventEmitter<EventModel>();

  readonly maxTitle = MAX_TASK_TITLE;
  draft = { title: '', assigneeUserId: '', dueDate: '' };
  busy = false;
  error = '';

  get userId(): string { return this.auth.user()?.id ?? ''; }
  get role() { return this.event && this.userId ? getEventRole(this.event, this.userId) : null; }
  get manage(): boolean { return canManageTasks(this.role); }
  /** Built once per event object: new arrays on every check would rebuild the rows and options each time. */
  private memo: { event: EventModel; members: ReturnType<typeof everyone>; tasks: EventTask[] } | null = null;
  private get view() {
    if (this.memo?.event !== this.event) this.memo = { event: this.event, members: everyone(this.event), tasks: sortTasks(this.event.tasks ?? []) };
    return this.memo;
  }
  get members() { return this.view.members; }
  get tasks(): EventTask[] { return this.view.tasks; }
  byId(_: number, t: EventTask): string { return t.id; }
  byUser(_: number, m: { userId: string }): string { return m.userId; }
  get progress() { return taskProgress(this.event.tasks ?? [], formatEventDate(new Date())); }

  canTick(t: EventTask): boolean { return canTickTask(this.role, this.userId, t); }
  isLate(t: EventTask): boolean { return t.status === 'open' && !!t.dueDate && t.dueDate < formatEventDate(new Date()); }

  assigneeName(t: EventTask): string {
    if (!t.assigneeUserId) return 'Not assigned';
    if (t.assigneeUserId === this.userId) return 'You';
    return this.members.find((m) => m.userId === t.assigneeUserId)?.name ?? 'Former member';
  }

  async add(): Promise<void> {
    if (this.busy || !this.manage) return;
    const problem = taskProblem(this.event, this.draft);
    if (problem) { this.error = problem; return; }
    const task: EventTask = { id: crypto.randomUUID(), title: this.draft.title.trim(), assigneeUserId: this.draft.assigneeUserId, dueDate: this.draft.dueDate, status: 'open' };
    const saved = await this.save((fresh) => {
      const again = taskProblem(fresh, this.draft);
      if (again) throw new Error(again);
      return { ...fresh, tasks: [...fresh.tasks, task] };
    });
    if (!saved) return;
    this.draft = { title: '', assigneeUserId: '', dueDate: '' };
    if (task.assigneeUserId && task.assigneeUserId !== this.userId) {
      void this.notifications.notifyUser(task.assigneeUserId, 'event_updated', 'New task for you',
        `${task.title} (${saved.name})${task.dueDate ? ', due ' + task.dueDate : ''}.`,
        `/events/${encodeURIComponent(saved.id)}`, { type: 'event', refId: saved.id }).catch(() => false);
    }
  }

  async toggle(t: EventTask): Promise<void> {
    if (this.busy || !this.canTick(t)) return;
    await this.save((fresh) => ({ ...fresh, tasks: fresh.tasks.map((x) => (x.id === t.id ? { ...x, status: x.status === 'done' ? 'open' as const : 'done' as const } : x)) }));
  }

  async remove(t: EventTask): Promise<void> {
    if (this.busy || !this.manage) return;
    await this.save((fresh) => ({ ...fresh, tasks: fresh.tasks.filter((x) => x.id !== t.id) }));
  }

  /** Re-reads the event, applies the change and saves it. Returns null and shows the error on failure. */
  private async save(change: (fresh: EventModel) => EventModel): Promise<EventModel | null> {
    this.busy = true; this.error = '';
    try {
      const fresh = await firstValueFrom(this.events.getEvent(this.event.id));
      const current = { ...fresh, team: Array.isArray(fresh.team) ? fresh.team : [], tasks: Array.isArray(fresh.tasks) ? fresh.tasks : [] };
      if (!getEventRole(current, this.userId)) throw new Error('You are no longer in this event team.');
      const saved = await firstValueFrom(this.events.updateEvent(change(current)));
      this.event = saved;
      this.changed.emit(saved);
      return saved;
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Could not save the tasks. Try again.';
      return null;
    } finally { this.busy = false; }
  }
}
