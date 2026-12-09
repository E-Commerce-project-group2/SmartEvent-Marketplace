import { Component, DestroyRef, EventEmitter, Input, Output, inject } from '@angular/core';
import { AiService } from '../../../../../core/ai/services/ai.service';
import type { Block } from '../../../../ai/forms/kit';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { EVENT_BUDGET_CATEGORIES, exceedsPlannedBudget } from '../../event.helpers';
import type { EventBudget, EventModel } from '../../models/event.model';

@Component({
  selector: 'app-event-budget-planner',
  standalone: false,
  templateUrl: './event-budget-planner.component.html',
  styleUrls: ['./event-budget-planner.component.css'],
})
export class EventBudgetPlannerComponent {
  @Input({ required: true }) event!: EventModel;
  @Input() disabled = false;
  @Output() review = new EventEmitter<EventBudget>();

  private readonly ai = inject(AiService);
  private request: AbortController | null = null;

  priorities = '';
  error = '';
  blocks: Block[] = [];
  suggestion: EventBudget | null = null;

  get busy(): boolean {
    return this.request !== null;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  async plan(): Promise<void> {
    if (this.busy || this.disabled) return;
    this.error = '';
    const { budget, type, attendees } = this.event;
    if (!Number.isFinite(budget.total) || budget.total <= 0 ||
        !Number.isInteger(attendees) || attendees < 1) {
      this.error = 'Set a positive event budget and a valid attendee count before planning.';
      return;
    }

    const notes = this.ai.security.clean(this.priorities, 800);
    const context = 'Attendees: ' + attendees + (notes ? '. Priorities: ' + notes : '.');
    const request = new AbortController();
    this.request = request;
    this.blocks = [];
    this.suggestion = null;
    try {
      const results = await PLANNING_FORMS['budget-planner'].run({
        text: key => key === 'type' ? type.toLowerCase() : key === 'notes' ? context : '',
        num: key => key === 'budget' ? budget.total : 0,
        bool: () => false,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });

      if (request.signal.aborted) return;
      const allocation = results.find(block => block.kind === 'table' && block.title === 'Allocation (calculated by the platform)');
      if (allocation?.kind !== 'table') {
        this.error = 'No budget allocation was returned. Try again.';
        return;
      }

      // The shared result includes a total row and columns for manually entered commitments.
      const allocations = allocation.rows.filter(([category]) => category !== 'Total').map(([category, planned]) => ({
        category: EVENT_BUDGET_CATEGORIES.find(name => name.toLowerCase() === String(category).trim().toLowerCase())
          ?? String(category).trim(),
        planned: Number(planned),
      }));
      const suggestion: EventBudget = { total: budget.total, currency: 'JOD', allocations };
      if (!allocations.length || allocations.some(item => !item.category ||
          !Number.isFinite(item.planned) || item.planned < 0) || exceedsPlannedBudget(suggestion)) {
        this.error = 'The proposed allocations are invalid or exceed the event budget. Try again.';
        return;
      }

      this.suggestion = suggestion;
      this.blocks = [{
        kind: 'table', title: 'Proposed allocations',
        head: ['Category', 'Planned JOD'],
        rows: allocations.map(item => [item.category, item.planned]),
      }, ...results.filter(block => block.kind === 'list' && block.title === 'AI suggestions')];
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not plan the budget. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  apply(): void {
    if (!this.suggestion || this.disabled || this.busy) return;
    if (this.suggestion.total !== this.event.budget.total) {
      this.error = 'The event budget changed. Generate a new allocation.';
      return;
    }
    this.review.emit(this.suggestion);
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
  }
}
