import { Component, Input, OnChanges, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OrderService } from '../../features/customer/cart/order.service';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import type { EventModel } from '../../features/customer/events/models/event.model';
import type { EventLinks } from '../../features/customer/events/services/event-links';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import { BookingService } from '../services/booking.service';
import { SharedModule } from '../../shared/shared.module';
import { buildBudgetLedger } from './event-budget-ledger';
import type { BudgetLedger } from './event-budget-ledger';
import { buildPostEventReport } from './post-event-analytics';
import type { PostEventReport } from './post-event-analytics';

/**
 * Event money and outcome panel: the AI-EVT-04 budget ledger (paid / confirmed / quoted / estimated / remaining) and, once the event is
 * completed, the AI-EVT-10 post-event report. Everything is calculated in TypeScript from saved records; nothing here is model output.
 */
@Component({
  selector: 'app-event-money',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="panel event-money" aria-labelledby="event-money-title">
      <h2 id="event-money-title">{{ 'ui.budget-ledger' | t }}</h2>
      <p *ngIf="loading" role="status">{{ 'ui.reading-orders-rentals-bookings-and-quotations' | t }}</p>
      <p *ngIf="error" class="message" role="alert">{{ error | tr }}</p>
      <ng-container *ngIf="ledger as l">
        <dl class="ledger">
          <dt>{{ 'ui.budget' | t }}</dt><dd>{{ l.budget | money }}</dd>
          <dt>{{ 'ui.paid' | t }}</dt><dd>{{ l.paid | money }}</dd>
          <dt>{{ 'ui.confirmed-not-paid-in-the-app' | t }}</dt><dd>{{ l.confirmed | money }}</dd>
          <dt>{{ 'ui.accepted-quotations' | t }}</dt><dd>{{ l.quoted | money }}</dd>
          <dt>{{ 'ui.pending-requests-estimated' | t }}</dt><dd>{{ l.estimated | money }}</dd>
          <dt *ngIf="l.deposit.held > 0">{{ 'Refundable rental deposit held (not spending)' | tr }}</dt><dd *ngIf="l.deposit.held > 0">{{ l.deposit.held | money }}</dd>
          <dt><strong>{{ 'ui.remaining' | t }}</strong></dt><dd><strong [class.over]="l.remaining < 0">{{ l.remaining | money }}</strong></dd>
          <dt>{{ 'ui.remaining-if-all-pending-requests-are-accepted' | t }}</dt><dd [class.over]="l.remainingIfAllAccepted < 0">{{ l.remainingIfAllAccepted | money }}</dd>
        </dl>
        <details *ngIf="l.quoteHistory.length">
          <summary>{{ 'Accepted quotations already counted through their order, rental or booking' | tr }} ({{ l.quoteHistory.length }})</summary>
          <p *ngFor="let h of l.quoteHistory">{{ h.label }} · {{ h.amount | money }} · {{ (h.reason.endsWith('-closed') ? 'its order, rental or booking was cancelled, so it is not counted' : 'counted once through its order, rental or booking') | tr }}</p>
        </details>
        <p *ngIf="l.unknown.length" class="message">{{ 'ui.not-counted-because-the-amount-is-unknown' | t }} {{ l.unknown.join(', ') }}.</p>
      </ng-container>
      <ng-container *ngIf="report as r">
        <h3>{{ 'ui.after-the-event' | t }}</h3>
        <p *ngIf="!r.ready" class="text-muted">{{ r.reason }}</p>
        <ng-container *ngIf="r.ready">
          <p>{{ 'ui.requirements-done' | t }} {{ r.requirements.done }} {{ 'ui.of' | t }} {{ r.requirements.total }}<span *ngIf="r.requirementsDonePct !== null"> ({{ r.requirementsDonePct }}%)</span>{{ 'ui.tasks-done' | t }} {{ r.tasks.done }} {{ 'ui.of' | t }} {{ r.tasks.total }}.</p>
          <p *ngIf="r.spentJod !== null">{{ 'ui.spent' | t }} {{ r.spentJod | money }} {{ 'ui.of' | t }} {{ r.budgetJod | money }}: {{ r.varianceJod! >= 0 ? ('under budget by' | tr) + ' ' : ('over budget by' | tr) + ' ' }}{{ (r.varianceJod! < 0 ? -r.varianceJod! : r.varianceJod!) | money }}.</p>
          <p *ngIf="r.spentJod === null" class="message">{{ r.reason }}</p>
        </ng-container>
      </ng-container>
    </section>
  `,
  styles: ['.ledger{display:grid;grid-template-columns:1fr auto;gap:.25rem 1rem}.ledger dd{margin:0;text-align:end}.over{color:var(--color-danger,#b00020)}'],
})
export class EventMoneyComponent implements OnChanges {
  @Input({ required: true }) event!: EventModel;
  @Input() links: EventLinks | null = null;
  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);
  private readonly quotes = inject(QuoteRequestService);
  ledger: BudgetLedger | null = null;
  report: PostEventReport | null = null;
  loading = false;
  error = '';
  private run = 0;

  ngOnChanges(): void {
    this.report = this.event ? buildPostEventReport(this.event, this.links) : null;
    void this.load();
  }

  private async load(): Promise<void> {
    const user = this.auth.user();
    if (!this.event || !user) return;
    const run = ++this.run;
    this.loading = true;
    this.error = '';
    try {
      const [orders, rentals, bookings, requests] = await Promise.all([
        this.orders.getByEvent(this.event.id),
        this.rentals.getByEvent(this.event.id),
        this.bookings.getByEvent(this.event.id),
        firstValueFrom(this.quotes.list(this.event.id, this.event.userId)),
      ]);
      if (run !== this.run) return;
      this.ledger = buildBudgetLedger({
        budgetJod: this.event.budget.total,
        orders: orders.map((o) => ({ label: `Order ${o.orderNumber}`, status: o.status, payment: o.payment as never, rfqId: o.rfqId ?? null, acceptedQuoteId: o.acceptedQuoteId ?? null })),
        rentals: rentals.map((r) => ({ label: `Rental ${r.rentalNumber}`, status: r.status, payment: r.payment as never, pricing: r.pricing ?? null, rfqId: r.rfqId ?? null, acceptedQuoteId: r.acceptedQuoteId ?? null })),
        bookings: bookings.map((b) => ({ label: b.serviceSnapshot?.name || `Booking ${b.bookingNumber}`, status: b.status, pricing: b.pricing, payment: b.payment ?? null, rfqId: b.rfqId ?? null, acceptedQuoteId: b.acceptedQuoteId ?? null })),
        acceptedQuotes: requests.filter((q) => q.status === 'awarded' && q.acceptedQuoteId).flatMap((q) => {
          const accepted = q.quotes.find((x) => x.id === q.acceptedQuoteId);
          return accepted ? [{ label: `Quotation ${accepted.id}`, currency: accepted.currency, items: accepted.items, deliveryFee: accepted.deliveryFee, rfqId: String(q.id), quoteId: accepted.id }] : [];
        }),
      });
    } catch {
      if (run === this.run) {
        this.ledger = null;
        this.error = 'The budget ledger could not be loaded, so no totals are shown.';
      }
    } finally {
      if (run === this.run) this.loading = false;
    }
  }
}
