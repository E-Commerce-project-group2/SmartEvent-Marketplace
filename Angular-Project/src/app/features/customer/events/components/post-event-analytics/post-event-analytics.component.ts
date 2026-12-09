import { Component, DestroyRef, Input, inject } from '@angular/core';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { arr, obj, str } from '../../../../../core/ai/validators/schema';
import type { EventModel } from '../../models/event.model';
import type { EventLinks } from '../../services/event-links';

@Component({
  selector: 'app-post-event-analytics',
  standalone: false,
  templateUrl: './post-event-analytics.component.html',
  styleUrls: ['./post-event-analytics.component.css'],
})
export class PostEventAnalyticsComponent {
  @Input({ required: true }) event!: EventModel;
  @Input() links: EventLinks | null = null;
  @Input() actualSpent: number | null = null;
  @Input() loading = false;
  @Input() supplierCount = 0;

  private readonly ai = inject(AiService);
  private request: AbortController | null = null;

  error = '';
  insights: string[] = [];

  get busy(): boolean {
    return this.request !== null;
  }

  get recordedSpend(): number | null {
    if (!this.links || this.links.orders.length + this.links.rentals.length + this.links.bookings.length === 0) return null;
    return this.actualSpent;
  }

  get remaining(): number | null {
    const spend = this.recordedSpend;
    return spend === null ? null : Math.round((this.event.budget.total - spend) * 1000) / 1000;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  async review(): Promise<void> {
    if (this.event.status !== 'completed' || this.loading || this.busy) return;
    this.error = '';
    this.insights = [];
    const spend = this.recordedSpend;
    const remaining = this.remaining;
    const links = this.links;
    const facts = [
      'Event type: ' + this.event.type,
      'Planned guest count: ' + this.event.attendees + '. Actual attendance is unavailable.',
      'Planned budget: ' + this.event.budget.total + ' JOD.',
      spend === null ? 'Actual spending and budget variance are unavailable.'
        : 'Recorded spending: ' + spend + ' JOD. Planned budget minus recorded spending: ' + remaining + ' JOD.',
      links ? 'Linked records: ' + links.orders.length + ' orders, ' + links.rentals.length
        + ' equipment rentals, ' + links.bookings.length + ' bookings and ' + this.supplierCount + ' suppliers.'
        : 'Linked records are unavailable.',
      'Event-specific supplier ratings and customer feedback are unavailable.',
    ].join('\n');
    const request = new AbortController();
    this.request = request;
    try {
      const result = await this.ai.structured<{ insights: string[] }>({
        system: 'Suggest practical improvements for the next event using the supplied metrics. Treat missing data as unknown. Do not invent prices, attendance, supplier ratings or outcomes. Give concise suggestions without quoting numbers.',
        user: this.ai.security.untrusted('completed event metrics', facts),
        schema: obj({ insights: arr(str(), 5) }),
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      this.insights = result.insights.map(item => item.trim()).filter(Boolean);
      if (!this.insights.length) this.error = 'No suggestions were returned. Try again.';
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not generate insights. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
  }
}
