import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EventTasksComponent } from '../../../customer/events/components/event-tasks/event-tasks.component';
import { EventTeamMessagesComponent } from '../../../customer/events/components/event-team-messages/event-team-messages.component';
import { EventTeamComponent } from '../../../customer/events/components/event-team/event-team.component';
import { formatEventDate } from '../../../customer/events/event.helpers';
import type { EventModel } from '../../../customer/events/models/event.model';
import { AiService } from '../../../../core/ai/services/ai.service';
import { TranslateTextPipe } from '../../../../core/i18n/i18n.pipes';
import { EventAiAccessService } from '../../../../core/integration/event-ai-access.service';
import type { OpenEvent } from '../../../../core/integration/event-ai-access.service';
import { checkDraft, planPermissions, rosterOf, runTeamPlan } from '../../../../core/integration/event-team-plan';
import type { DraftCheck, TeamPlanDraft } from '../../../../core/integration/event-team-plan';

/**
 * AIF-26 "Draft team plan with AI" workspace (route /ai/event-team/:eventId).
 * - Shared schedule (read only here), task progress, invitations, assignments and team messages reuse the existing event components,
 *   each with its own explicit button.
 * - The AI action drafts tasks, assignees (from the current roster only), due dates and an optional message through AiService.structured.
 *   The draft is an editable preview; nothing is saved until the customer presses Save and then confirms. Cancel writes nothing.
 *   Saving re-opens the event, re-checks the role and the roster, then writes (EventAiAccessService.applyTeamPlan).
 */
@Component({
  selector: 'app-event-team-plan',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateTextPipe, EventTasksComponent, EventTeamComponent, EventTeamMessagesComponent],
  template: `
    <section class="workspace">
      <a [routerLink]="['/events', eventId]" *ngIf="eventId">{{ 'Back to event' | tr }}</a>
      <h1>{{ 'Event team workspace' | tr }}</h1>
      <p *ngIf="loading" role="status">{{ 'Loading the event…' | tr }}</p>
      <p *ngIf="loadError" class="form-error" role="alert">{{ loadError | tr }} <button type="button" class="btn btn-secondary" (click)="load()" *ngIf="canRetry">{{ 'Try again' | tr }}</button></p>

      <ng-container *ngIf="event && open">
        <p class="hint">{{ event.name }} · {{ event.date }} · {{ 'Your role' | tr }}: {{ open.role | tr }}</p>

        <article class="card">
          <h2>{{ 'AI team plan' | tr }}</h2>
          <p class="hint">{{ 'The AI drafts tasks, people and dates from the schedule, the existing tasks and your team. You edit the draft; nothing is saved until you confirm.' | tr }}</p>
          <p class="hint" *ngIf="!perm.tasks">{{ 'Only the event owner or an editor can add tasks.' | tr }}</p>
          <p class="hint" *ngIf="roster.length < 2">{{ 'Your team has no other members yet, so tasks will be unassigned unless you invite someone below.' | tr }}</p>
          <div class="actions">
            <button type="button" class="btn btn-primary" (click)="generate()" [disabled]="busy || saving || !perm.tasks">{{ (busy ? 'Drafting…' : 'Draft team plan with AI') | tr }}</button>
            <button type="button" class="btn btn-secondary" (click)="cancelGenerate()" *ngIf="busy">{{ 'Cancel' | tr }}</button>
            <a class="btn btn-secondary" [routerLink]="['/ai/event-review', eventId]">{{ 'Review event plan with AI' | tr }}</a>
          </div>
          <p *ngIf="busy" role="status">{{ 'The AI is drafting the plan…' | tr }}</p>
          <p *ngIf="aiError" class="form-error" role="alert">{{ aiError | tr }}</p>
          <p *ngIf="notice" class="notice" role="status">{{ notice | tr }}</p>
          <ul *ngIf="warnings.length" class="form-error"><li *ngFor="let w of warnings">{{ w | tr }}</li></ul>

          <form *ngIf="draft as d" (ngSubmit)="askConfirm()" novalidate class="preview">
            <h3>{{ 'Draft preview (editable)' | tr }}</h3>
            <div class="row" *ngFor="let t of d.tasks; trackBy: byKey">
              <label>{{ 'Task' | tr }}
                <input type="text" [name]="'title-' + t.key" [(ngModel)]="t.title" maxlength="120" (ngModelChange)="recheck()" [disabled]="confirming || saving" />
              </label>
              <label>{{ 'Assign to' | tr }}
                <select [name]="'who-' + t.key" [(ngModel)]="t.assigneeUserId" (ngModelChange)="recheck()" [disabled]="confirming || saving">
                  <option value="">{{ 'Not assigned' | tr }}</option>
                  <option *ngFor="let m of roster" [value]="m.userId">{{ m.name }} ({{ m.role | tr }})</option>
                </select>
              </label>
              <label>{{ 'Due' | tr }}
                <input type="date" [name]="'due-' + t.key" [(ngModel)]="t.dueDate" [min]="today" [max]="event.date" (ngModelChange)="recheck()" [disabled]="confirming || saving" />
              </label>
              <button type="button" class="link" (click)="removeTask(t.key)" [disabled]="confirming || saving">{{ 'Remove' | tr }}</button>
              <p class="form-error" role="alert" *ngIf="check?.tasks?.[t.key] as p">{{ p | tr }}</p>
            </div>
            <label class="msg">{{ 'Coordination message to the team (optional)' | tr }}
              <textarea name="msg" rows="3" dir="auto" maxlength="1000" [(ngModel)]="d.message" (ngModelChange)="recheck()" [disabled]="confirming || saving"></textarea>
            </label>
            <label class="inline"><input type="checkbox" name="sendMsg" [(ngModel)]="sendMessage" [disabled]="confirming || saving || !d.message.trim()" /> {{ 'Also send this message to the team' | tr }}</label>
            <p class="form-error" role="alert" *ngIf="check?.message">{{ check?.message | tr }}</p>

            <div class="actions" *ngIf="!confirming">
              <button type="submit" class="btn btn-primary" [disabled]="saving || !canSave">{{ 'Save the plan…' | tr }}</button>
              <button type="button" class="btn btn-secondary" (click)="discard()" [disabled]="saving">{{ 'Discard draft' | tr }}</button>
            </div>
            <div class="confirm" *ngIf="confirming" role="alertdialog" [attr.aria-label]="'Confirm' | tr">
              <p><strong>{{ 'Please confirm' | tr }}:</strong> {{ d.tasks.length }} {{ 'tasks will be added to this event' | tr }}<ng-container *ngIf="assignedCount"> ({{ assignedCount }} {{ 'assigned; each assignee is notified' | tr }})</ng-container><ng-container *ngIf="sendMessage && d.message.trim()">, {{ 'and the message is sent to the team' | tr }}</ng-container>.</p>
              <div class="actions">
                <button type="button" class="btn btn-primary" (click)="confirmSave()" [disabled]="saving">{{ (saving ? 'Saving…' : 'Confirm and save') | tr }}</button>
                <button type="button" class="btn btn-secondary" (click)="cancelConfirm()" [disabled]="saving">{{ 'Cancel' | tr }}</button>
              </div>
            </div>
          </form>
        </article>

        <article class="card">
          <h2>{{ 'Shared schedule' | tr }}</h2>
          <p *ngIf="!event.schedule.length" class="hint">{{ 'No schedule is saved yet. The owner or an editor can add it on the event page.' | tr }}</p>
          <ul *ngIf="event.schedule.length"><li *ngFor="let s of schedule">{{ s.start }}–{{ s.end }} {{ s.title }}<ng-container *ngIf="s.speaker"> ({{ s.speaker }})</ng-container></li></ul>
        </article>

        <article class="card"><app-event-tasks [event]="event" (changed)="onChanged($event)"></app-event-tasks></article>
        <article class="card"><h2>{{ 'Team and invitations' | tr }}</h2><app-event-team [event]="event" (changed)="onChanged($event)"></app-event-team></article>
        <article class="card"><app-event-team-messages [event]="event"></app-event-team-messages></article>
      </ng-container>
    </section>
  `,
  styles: [`
    .workspace { display: grid; gap: var(--space-3, 1rem); max-width: 960px; margin: 0 auto; padding: var(--space-4, 1.5rem); }
    .card { border: 1px solid var(--border, #ddd); border-radius: 8px; padding: var(--space-3, 1rem); display: grid; gap: var(--space-2, .5rem); }
    .card h2 { font-size: 1rem; margin: 0; }
    .actions { display: flex; gap: var(--space-2, .5rem); flex-wrap: wrap; }
    .row { display: grid; grid-template-columns: 2fr 1.4fr 1fr auto; gap: var(--space-2, .5rem); align-items: end; }
    .row .form-error { grid-column: 1 / -1; margin: 0; }
    label { display: grid; gap: 2px; font-size: 13px; } label.inline { display: flex; gap: 6px; align-items: center; }
    .hint { color: var(--text-muted); font-size: 13px; margin: 0; }
    .confirm { border: 1px solid var(--primary, #444); border-radius: 8px; padding: var(--space-2, .5rem); }
    .link { background: none; border: 0; color: var(--primary); cursor: pointer; }
    @media (max-width: 640px) { .row { grid-template-columns: 1fr; } }
  `],
})
export class EventTeamPlanComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly access = inject(EventAiAccessService);
  private readonly ai = inject(AiService);

  eventId = '';
  open: OpenEvent | null = null;
  event: EventModel | null = null;
  draft: TeamPlanDraft | null = null;
  check: DraftCheck | null = null;
  sendMessage = false;
  confirming = false;
  loading = false;
  busy = false;
  saving = false;
  loadError = '';
  canRetry = false;
  aiError = '';
  notice = '';
  warnings: string[] = [];
  readonly today = formatEventDate(new Date());
  private request: AbortController | null = null;
  private run = 0;

  get perm() { return planPermissions(this.open?.role ?? null); }
  get roster() { return this.event ? rosterOf(this.event) : []; }
  get schedule() { return [...(this.event?.schedule ?? [])].sort((a, b) => a.start.localeCompare(b.start)); }
  get assignedCount(): number { return this.draft?.tasks.filter((t) => t.assigneeUserId).length ?? 0; }
  get canSave(): boolean { return !!this.check?.ok; }
  byKey(_: number, t: { key: string }): string { return t.key; }

  ngOnInit(): void {
    this.eventId = this.route.snapshot.paramMap.get('eventId') ?? '';
    void this.load();
  }

  ngOnDestroy(): void {
    this.request?.abort();
  }

  async load(): Promise<void> {
    const run = ++this.run;
    this.loading = true; this.loadError = ''; this.canRetry = false;
    try {
      const open = await this.access.open(this.eventId);
      if (run !== this.run) return;
      this.open = open; this.event = open.event;
    } catch (error) {
      if (run !== this.run) return;
      this.open = null; this.event = null; this.draft = null;
      const message = error instanceof Error ? error.message : '';
      const denied = message.includes('unavailable to your account') || message.includes('customer account');
      this.loadError = denied ? message : 'Could not load the event. Please try again.';
      this.canRetry = !denied;
    } finally {
      if (run === this.run) this.loading = false;
    }
  }

  onChanged(event: EventModel): void {
    this.event = event;
    if (this.draft) this.recheck();
  }

  async generate(): Promise<void> {
    if (this.busy || this.saving || !this.open) return;
    this.aiError = ''; this.notice = ''; this.warnings = []; this.draft = null; this.check = null; this.confirming = false; this.busy = true;
    const request = new AbortController();
    this.request = request;
    try {
      // the event is read again (fresh roster, fresh role) and the facts sent to the model come from that read only
      const open = await this.access.open(this.eventId);
      if (!planPermissions(open.role).tasks) throw new Error('Only the event owner or an editor can add tasks.');
      if (request.signal.aborted) return;
      this.open = open; this.event = open.event;
      const draft = await runTeamPlan(this.ai, open.event, this.today, request.signal);
      if (request.signal.aborted) return;
      this.draft = draft;
      this.sendMessage = false;
      this.recheck();
    } catch (error) {
      if (!request.signal.aborted) {
        this.aiError = error instanceof Error && error.message
          ? 'The team plan could not be drafted: ' + error.message
          : 'The AI service is unavailable. No draft was created.';
      }
    } finally {
      if (this.request === request) { this.request = null; this.busy = false; }
    }
  }

  cancelGenerate(): void {
    this.request?.abort();
    this.request = null;
    this.busy = false;
  }

  recheck(): void {
    this.check = this.event && this.draft ? checkDraft(this.event, this.draft, this.today) : null;
  }

  removeTask(key: string): void {
    if (!this.draft) return;
    this.draft = { ...this.draft, tasks: this.draft.tasks.filter((t) => t.key !== key) };
    this.recheck();
  }

  askConfirm(): void {
    this.recheck();
    if (this.canSave) this.confirming = true;
  }

  cancelConfirm(): void {
    this.confirming = false;
  }

  discard(): void {
    this.draft = null; this.check = null; this.confirming = false; this.sendMessage = false;
  }

  async confirmSave(): Promise<void> {
    if (!this.draft || this.saving) return;
    this.saving = true; this.aiError = ''; this.warnings = [];
    try {
      const outcome = await this.access.applyTeamPlan(this.eventId, this.draft, { saveTasks: true, sendMessage: this.sendMessage && !!this.draft.message.trim() });
      this.event = { ...outcome.event }; // a new object so the embedded task list and message thread reload
      this.notice = `${outcome.savedTasks} tasks saved${outcome.messageSent ? ' and the message was sent' : ''}.`;
      this.warnings = outcome.warnings;
      this.discard();
    } catch (error) {
      // nothing is shown as saved: the draft stays so it can be fixed (for example after a team change)
      this.aiError = error instanceof Error ? error.message : 'The plan could not be saved. Please try again.';
      this.confirming = false;
      try {
        const open = await this.access.open(this.eventId);
        this.open = open; this.event = open.event;
        this.recheck();
      } catch {
        this.draft = null; this.open = null; this.event = null;
        this.loadError = 'This event is unavailable to your account.';
      }
    } finally {
      this.saving = false;
    }
  }
}
