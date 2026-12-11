import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AiService } from '../../../../core/ai/services/ai.service';
import { MoneyPipe, TranslateTextPipe } from '../../../../core/i18n/i18n.pipes';
import { EventAiAccessService } from '../../../../core/integration/event-ai-access.service';
import type { OpenEvent } from '../../../../core/integration/event-ai-access.service';
import { buildReviewFacts, runPlanReview } from '../../../../core/integration/event-plan-review';
import type { PlanReview, ReviewFacts } from '../../../../core/integration/event-plan-review';

/**
 * AIF-25 "Review event plan with AI" (route /ai/event-review/:eventId).
 * The overview is counted from the event's saved records and is read-only. The AI action sends those facts (never raw records or other
 * events) through AiService.structured and shows gaps and ordered next steps. Generating a review changes nothing.
 */
@Component({
  selector: 'app-event-plan-review',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateTextPipe, MoneyPipe],
  template: `
    <section class="review">
      <a [routerLink]="['/events', eventId]" *ngIf="eventId">{{ 'Back to event' | tr }}</a>
      <h1>{{ 'Event plan overview' | tr }}</h1>

      <p *ngIf="loading" role="status">{{ 'Loading the event…' | tr }}</p>
      <p *ngIf="loadError" class="form-error" role="alert">{{ loadError | tr }} <button type="button" class="btn btn-secondary" (click)="load()" *ngIf="canRetry">{{ 'Try again' | tr }}</button></p>

      <ng-container *ngIf="facts as f">
        <p class="hint">{{ f.event.name }} · {{ f.event.type }} · {{ f.event.date }} ({{ f.event.daysLeft }} {{ 'days left' | tr }})</p>
        <p class="hint" *ngIf="open && open.role !== 'owner'">{{ 'You are a team member of this event. Payments and supplier records are visible to the event owner only.' | tr }}</p>

        <div class="grid">
          <article class="card">
            <h2>{{ 'Bookings and suppliers' | tr }}</h2>
            <p>{{ f.bookings.total }} {{ 'bookings' | tr }}</p>
            <ul><li *ngFor="let s of statuses(f)">{{ s[0] }}: {{ s[1] }}</li></ul>
            <p *ngIf="f.bookings.suppliers.length">{{ 'Suppliers' | tr }}: {{ f.bookings.suppliers.join(', ') }}</p>
          </article>
          <article class="card">
            <h2>{{ 'Payments' | tr }}</h2>
            <p>{{ 'Paid' | tr }}: {{ f.payments.paid }} · {{ 'Unpaid' | tr }}: {{ f.payments.unpaid }} · {{ 'Refunded' | tr }}: {{ f.payments.refunded }}</p>
          </article>
          <article class="card">
            <h2>{{ 'Budget' | tr }}</h2>
            <p>{{ 'Total' | tr }}: {{ f.budget.total | money }} · {{ 'Planned allocations' | tr }}: {{ f.budget.allocated | money }}</p>
            <p *ngIf="f.budget.overAllocated" class="warn">{{ 'Allocations are higher than the total budget.' | tr }}</p>
            <p *ngIf="f.budget.ledger as l">{{ 'Paid' | tr }} {{ l.paid | money }} · {{ 'Confirmed, unpaid' | tr }} {{ l.confirmed | money }} · {{ 'Remaining' | tr }} {{ l.remaining | money }}</p>
          </article>
          <article class="card">
            <h2>{{ 'Tasks and progress' | tr }}</h2>
            <p *ngIf="f.tasks.total; else noTasks">{{ f.tasks.done }} / {{ f.tasks.total }} {{ 'done' | tr }} ({{ f.tasks.pct }}%) · {{ f.tasks.overdue }} {{ 'overdue' | tr }} · {{ f.tasks.unassigned }} {{ 'unassigned' | tr }}</p>
            <ng-template #noTasks><p>{{ 'No tasks yet.' | tr }}</p></ng-template>
          </article>
          <article class="card">
            <h2>{{ 'Schedule and requirements' | tr }}</h2>
            <p>{{ f.schedule.items }} {{ 'schedule items' | tr }}<ng-container *ngIf="f.schedule.items"> ({{ f.schedule.first }}–{{ f.schedule.last }})</ng-container></p>
            <p>{{ 'Requirements' | tr }}: {{ f.requirements.open }} {{ 'open' | tr }}, {{ f.requirements.linked }} {{ 'linked' | tr }}, {{ f.requirements.done }} {{ 'done' | tr }}</p>
          </article>
        </div>

        <section class="card" *ngIf="f.missing.length">
          <h2>{{ 'What the saved records cannot show' | tr }}</h2>
          <ul><li *ngFor="let m of f.missing">{{ m | tr }}</li></ul>
        </section>

        <div class="actions">
          <button type="button" class="btn btn-primary" (click)="generate()" [disabled]="busy">{{ (busy ? 'Reviewing…' : 'Review event plan with AI') | tr }}</button>
          <button type="button" class="btn btn-secondary" (click)="cancel()" *ngIf="busy">{{ 'Cancel' | tr }}</button>
          <a class="btn btn-secondary" [routerLink]="['/ai/event-team', eventId]">{{ 'Draft team plan with AI' | tr }}</a>
        </div>
        <p class="hint">{{ 'The review only reads your saved event. It changes nothing.' | tr }}</p>
        <p *ngIf="busy" role="status">{{ 'The AI is reviewing the plan…' | tr }}</p>
        <p *ngIf="aiError" class="form-error" role="alert">{{ aiError | tr }}</p>

        <section class="card result" *ngIf="review as r" aria-live="polite">
          <h2>{{ 'AI review' | tr }}</h2>
          <p>{{ r.summary }}</p>
          <h3>{{ 'Gaps to fix' | tr }}</h3>
          <ol><li *ngFor="let g of r.gaps"><span class="badge {{ g.priority }}">{{ g.priority | tr }}</span> <strong>{{ g.area | tr }}</strong>: {{ g.issue }} <em>→ {{ g.action }}</em></li></ol>
          <h3>{{ 'Next steps, most urgent first' | tr }}</h3>
          <ol><li *ngFor="let s of r.nextSteps"><span class="badge {{ s.priority }}">{{ s.priority | tr }}</span> {{ s.step }}</li></ol>
          <ng-container *ngIf="r.cannotDetermine.length">
            <h3>{{ 'Cannot be determined' | tr }}</h3>
            <ul><li *ngFor="let c of r.cannotDetermine">{{ c | tr }}</li></ul>
          </ng-container>
        </section>
      </ng-container>
    </section>
  `,
  styles: [`
    .review { display: grid; gap: var(--space-3, 1rem); max-width: 960px; margin: 0 auto; padding: var(--space-4, 1.5rem); }
    .grid { display: grid; gap: var(--space-3, 1rem); grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
    .card { border: 1px solid var(--border, #ddd); border-radius: 8px; padding: var(--space-3, 1rem); }
    .card h2 { font-size: 1rem; margin: 0 0 .5rem; }
    .actions { display: flex; gap: var(--space-2, .5rem); flex-wrap: wrap; }
    .hint { color: var(--text-muted); font-size: 13px; margin: 0; }
    .warn { color: var(--color-danger, #b00020); }
    .badge { display: inline-block; font-size: 11px; padding: 0 6px; border-radius: 4px; border: 1px solid currentColor; text-transform: uppercase; }
    .badge.high { color: var(--color-danger, #b00020); } .badge.medium { color: #9a6700; } .badge.low { color: var(--text-muted); }
  `],
})
export class EventPlanReviewComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly access = inject(EventAiAccessService);
  private readonly ai = inject(AiService);

  eventId = '';
  open: OpenEvent | null = null;
  facts: ReviewFacts | null = null;
  review: PlanReview | null = null;
  loading = false;
  busy = false;
  loadError = '';
  canRetry = false;
  aiError = '';
  private request: AbortController | null = null;
  private run = 0;

  ngOnInit(): void {
    this.eventId = this.route.snapshot.paramMap.get('eventId') ?? '';
    void this.load();
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  statuses(f: ReviewFacts): [string, number][] {
    return Object.entries(f.bookings.byStatus);
  }

  async load(): Promise<void> {
    const run = ++this.run;
    this.loading = true; this.loadError = ''; this.canRetry = false; this.review = null; this.aiError = '';
    try {
      const open = await this.access.open(this.eventId);
      const input = await this.access.reviewInput(open);
      if (run !== this.run) return;
      this.open = open;
      this.facts = buildReviewFacts(input);
    } catch (error) {
      if (run !== this.run) return;
      this.open = null; this.facts = null;
      const message = error instanceof Error ? error.message : '';
      const denied = message.includes('unavailable to your account') || message.includes('customer account');
      this.loadError = denied ? message : 'Could not load the event. Please try again.';
      this.canRetry = !denied;
    } finally {
      if (run === this.run) this.loading = false;
    }
  }

  async generate(): Promise<void> {
    if (this.busy || !this.open) return;
    this.aiError = ''; this.review = null; this.busy = true;
    const request = new AbortController();
    this.request = request;
    try {
      // access is checked again before the facts are sent: a person removed from the team since the page opened gets nothing
      const open = await this.access.open(this.eventId);
      const facts = buildReviewFacts(await this.access.reviewInput(open));
      if (request.signal.aborted) return;
      this.open = open; this.facts = facts;
      const review = await runPlanReview(this.ai, facts, request.signal);
      if (request.signal.aborted) return;
      this.review = review;
    } catch (error) {
      if (!request.signal.aborted) {
        this.aiError = error instanceof Error && error.message
          ? 'The review could not be generated: ' + error.message
          : 'The AI service is unavailable. The review was not generated.';
      }
    } finally {
      if (this.request === request) { this.request = null; this.busy = false; }
    }
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
    this.busy = false;
  }
}
