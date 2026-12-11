import { Component, DestroyRef, Input, inject } from '@angular/core';
import type { OnChanges } from '@angular/core';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { arr, obj, str } from '../../../../../core/ai/validators/schema';
import { eventOutcomes } from '../../../../../core/integration/post-event-analytics';
import type { EventOutcomes, OutcomeReview } from '../../../../../core/integration/post-event-analytics';
import { ReviewService } from '../../../../../core/services/review.service';
import { formatEventDate } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import type { EventLinks } from '../../services/event-links';

@Component({
  selector: 'app-post-event-analytics',
  standalone: false,
  templateUrl: './post-event-analytics.component.html',
  styleUrls: ['./post-event-analytics.component.css'],
})
export class PostEventAnalyticsComponent implements OnChanges {
  @Input({ required: true }) event!: EventModel;
  @Input() links: EventLinks | null = null;
  @Input() actualSpent: number | null = null;
  @Input() loading = false;
  @Input() supplierCount = 0;

  private readonly ai = inject(AiService);
  private readonly reviewsApi = inject(ReviewService);
  private reviews: OutcomeReview[] = [];
  private reviewsFor = '';
  reviewsUnavailable = false;
  outcomes: EventOutcomes | null = null;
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

  /** AIF-30: supplier performance, booking efficiency, the customer's own reviews and issues, from stored records only. */
  ngOnChanges(): void {
    this.refreshOutcomes();
    if (this.event?.status === 'completed' && this.reviewsFor !== this.event.userId) {
      this.reviewsFor = this.event.userId;
      this.reviewsApi.byUser(this.event.userId)
        .then((rows) => { this.reviews = rows; this.reviewsUnavailable = false; })
        .catch(() => { this.reviews = []; this.reviewsUnavailable = true; })
        .finally(() => this.refreshOutcomes());
    }
  }

  private refreshOutcomes(): void {
    this.outcomes = this.event?.status === 'completed' && this.links ? eventOutcomes(this.event, this.links, this.reviews, formatEventDate(new Date())) : null;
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
      ...this.outcomeFacts(),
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

  private outcomeFacts(): string[] {
    const o = this.outcomes;
    if (!o) return ['Event-specific supplier ratings and customer feedback are unavailable.'];
    return [
      'Linked records completed: ' + o.efficiency.completed + ' of ' + o.efficiency.records + '; cancelled or rejected: ' + o.efficiency.cancelled + '.',
      ...o.suppliers.map((s) => 'Supplier ' + s.name + ': ' + s.completed + ' of ' + s.records + ' completed, ' + s.late + ' late, '
        + (s.rating === null ? 'no rating from the customer.' : 'customer rating ' + s.rating + ' of 5.')),
      o.feedback.count ? 'Customer reviews of this event: ' + o.feedback.count + ', average ' + o.feedback.average + ' of 5.' : 'The customer has not reviewed these records.',
      ...(o.issues.length ? ['Issues: ' + o.issues.join('; ')] : ['No recorded issues.']),
    ];
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
  }
}
