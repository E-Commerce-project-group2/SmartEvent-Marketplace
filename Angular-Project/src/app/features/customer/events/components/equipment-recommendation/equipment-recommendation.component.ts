import { Component, DestroyRef, EventEmitter, Input, Output, inject } from '@angular/core';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { PRODUCT_CATEGORIES } from '../../../../../core/ai/models/domain.models';
import type { Block } from '../../../../ai/forms/kit';
import { SHOPPING_FORMS } from '../../../../ai/forms/shopping';
import type { EventModel, EventRequirement } from '../../models/event.model';

type SuggestedRequirement = Pick<EventRequirement, 'label' | 'category' | 'quantity'>;

@Component({
  selector: 'app-equipment-recommendation',
  standalone: false,
  templateUrl: './equipment-recommendation.component.html',
  styleUrls: ['./equipment-recommendation.component.css'],
})
export class EquipmentRecommendationComponent {
  @Input({ required: true }) event!: EventModel;
  @Input() disabled = false;
  @Output() addToChecklist = new EventEmitter<SuggestedRequirement>();

  private readonly ai = inject(AiService);
  private request: AbortController | null = null;

  needs = '';
  status = '';
  error = '';
  results: Block[] = [];
  suggestions: { category: string; quantity: number; added: boolean }[] = [];
  addedMessage = '';

  get busy(): boolean {
    return this.request !== null;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  async recommend(): Promise<void> {
    if (this.busy || this.disabled) return;
    this.error = '';

    const needs = this.ai.security.clean(this.needs);
    const guests = this.event.attendees;
    if (!needs || !Number.isInteger(guests) || guests < 1) {
      this.error = 'Describe what you need and make sure the event has a valid guest count.';
      return;
    }

    const existing = this.ai.security.clean(this.event.requirements
      .map(item => item.quantity + ' × ' + item.label).join(', '), 1200);
    const context = this.event.type + ' on ' + this.event.date + '. Needs: ' + needs
      + (existing ? '. Existing checklist: ' + existing : '');
    const request = new AbortController();
    this.request = request;
    this.status = 'Looking for equipment…';
    this.results = [];
    this.suggestions = [];
    this.addedMessage = '';
    try {
      const results = await SHOPPING_FORMS['equipment-recommendation'].run({
        text: key => key === 'request' ? context : '',
        num: key => key === 'guests' ? guests : 0,
        bool: () => false,
        files: () => [],
        ids: () => [],
      }, {
        ai: this.ai, signal: request.signal,
        status: message => { if (this.request === request) this.status = message; },
      });
      if (request.signal.aborted) return;
      this.results = results;

      // The shared recommender's equipment table starts with category and estimated quantity.
      const equipment = results.find(block => block.kind === 'table' && block.title === 'Recommended equipment');
      if (equipment?.kind === 'table') {
        this.suggestions = equipment.rows.map(([category, quantity]) => ({
          category: String(category), quantity: Number(quantity), added: false,
        })).filter(item => PRODUCT_CATEGORIES.some(category => category === item.category) &&
          Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 20_000);
      }
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not recommend equipment. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  add(suggestion: { category: string; quantity: number; added: boolean }): void {
    if (this.disabled || suggestion.added || !Number.isInteger(suggestion.quantity) ||
        suggestion.quantity < 1 || suggestion.quantity > 20_000) {
      this.error = 'Enter a whole quantity between 1 and 20,000.';
      return;
    }

    this.error = '';
    this.addToChecklist.emit({ label: suggestion.category, category: suggestion.category, quantity: suggestion.quantity });
    suggestion.added = true;
    this.addedMessage = suggestion.category + ' added to the checklist. Save requirements to keep it.';
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
    this.status = '';
  }
}
