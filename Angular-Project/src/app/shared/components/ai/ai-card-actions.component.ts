import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import type { AiCard } from '../../../core/ai/models/ai.models';
import { AiService } from '../../../core/ai/services/ai.service';
import type { CartProposal, CartProposalInput } from '../../../core/integration/ai-cart-proposal';

/**
 * The practical step after an AI recommendation (brief, section 8): put the product in the cart, or add it to one of the customer's events.
 * Nothing is saved without a click on "Confirm". Prices, stock and dates are checked again by the platform at that moment.
 */
@Component({
  selector: 'app-ai-card-actions',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateTextPipe],
  template: `
    <div class="actions" *ngIf="isCustomer && card.productId">
      <div class="row" *ngIf="!open">
        <button type="button" (click)="openCart()">{{ 'Add to cart' | tr }}</button>
        <button type="button" (click)="openEvent()">{{ 'Add to my event' | tr }}</button>
      </div>

      <form *ngIf="open === 'cart'" (ngSubmit)="preview()" novalidate>
        <label *ngIf="modes.length > 1">{{ 'Rent or buy' | tr }}
          <select name="mode" [(ngModel)]="mode" (ngModelChange)="proposal = null">
            <option *ngFor="let m of modes" [value]="m">{{ (m === 'rent' ? 'Rent' : 'Buy') | tr }}</option>
          </select>
        </label>
        <label>{{ 'Quantity' | tr }} <input type="number" name="qty" min="1" step="1" [(ngModel)]="quantity" (ngModelChange)="proposal = null" /></label>
        <ng-container *ngIf="mode === 'rent'">
          <label>{{ 'From' | tr }} <input type="date" name="start" [(ngModel)]="start" (ngModelChange)="proposal = null" /></label>
          <label>{{ 'To' | tr }} <input type="date" name="end" [(ngModel)]="end" (ngModelChange)="proposal = null" /></label>
        </ng-container>
        <p class="check" *ngIf="proposal">
          {{ ('Unit price' | tr) + ': ' + proposal.unitPrice + ' JOD · ' + ('Estimated total' | tr) + ': ' + proposal.estimatedTotal + ' JOD · ' + ('Available' | tr) + ': ' + proposal.unitsAvailable }}
        </p>
        <div class="row">
          <button type="submit" *ngIf="!proposal" [disabled]="busy">{{ 'Check price' | tr }}</button>
          <button type="button" class="primary" *ngIf="proposal" [disabled]="busy" (click)="addToCart()">{{ 'Confirm and add to cart' | tr }}</button>
          <button type="button" (click)="close()">{{ 'Cancel' | tr }}</button>
        </div>
      </form>

      <form *ngIf="open === 'event'" (ngSubmit)="addToEvent()" novalidate>
        <span *ngIf="events === null">{{ 'Loading your events…' | tr }}</span>
        <span *ngIf="events?.length === 0">{{ 'You have no open event yet.' | tr }} <a routerLink="/events">{{ 'Create an event' | tr }}</a></span>
        <ng-container *ngIf="events?.length">
          <label>{{ 'Event' | tr }}
            <select name="event" [(ngModel)]="eventId">
              <option *ngFor="let e of events" [value]="e.id">{{ e.name }} ({{ e.date }})</option>
            </select>
          </label>
          <label>{{ 'Quantity' | tr }} <input type="number" name="eqty" min="1" step="1" [(ngModel)]="quantity" /></label>
        </ng-container>
        <div class="row">
          <button type="submit" class="primary" *ngIf="events?.length" [disabled]="busy || !eventId">{{ 'Confirm and add to the event' | tr }}</button>
          <button type="button" (click)="close()">{{ 'Cancel' | tr }}</button>
        </div>
      </form>

      <p class="message" role="status" *ngIf="message" [class.ok]="ok">{{ message | tr }}</p>
    </div>
  `,
  styles: [
    `
      .actions { position: relative; z-index: 1; display: grid; gap: var(--space-2); margin-top: var(--space-2); }
      .row { display: flex; flex-wrap: wrap; gap: var(--space-2); }
      form { display: grid; gap: var(--space-2); }
      label { display: grid; gap: 2px; font-size: 12px; }
      input, select { font: inherit; padding: var(--space-1) var(--space-2); border: 1px solid var(--input-border); border-radius: var(--radius-control); }
      button { padding: var(--space-1) var(--space-3); border: 1px solid var(--input-border); border-radius: var(--radius-control); background: var(--surface); cursor: pointer; font-size: 13px; }
      button.primary { background: var(--primary); color: var(--surface); border-color: var(--primary); }
      .check { margin: 0; font-size: 12px; }
      .message { margin: 0; font-size: 12px; color: var(--warning); }
      .message.ok { color: var(--success); }
    `,
  ],
})
export class AiCardActionsComponent {
  @Input({ required: true }) card!: AiCard;

  private readonly ai = inject(AiService);
  readonly isCustomer = inject(AuthService).user()?.role === 'customer';

  open: 'cart' | 'event' | null = null;
  mode: 'rent' | 'buy' = 'rent';
  quantity = 1;
  start = '';
  end = '';
  proposal: CartProposal | null = null;
  events: { id: string; name: string; date: string }[] | null = null;
  eventId = '';
  busy = false;
  message = '';
  ok = false;

  get modes(): ('rent' | 'buy')[] {
    return this.card.offer === 'sale' ? ['buy'] : this.card.offer === 'rent' ? ['rent'] : ['rent', 'buy'];
  }

  openCart(): void {
    this.reset();
    this.mode = this.modes[0]!;
    this.open = 'cart';
  }

  async openEvent(): Promise<void> {
    this.reset();
    this.open = 'event';
    try {
      this.events = await this.ai.myOpenEvents();
      this.eventId = this.events[0]?.id ?? '';
    } catch (e) {
      this.events = [];
      this.fail(e);
    }
  }

  close(): void {
    this.reset();
    this.open = null;
  }

  private input(): CartProposalInput {
    return {
      productId: this.card.productId!,
      mode: this.mode,
      quantity: Math.floor(Number(this.quantity)),
      startDate: this.mode === 'rent' ? this.start || null : null,
      endDate: this.mode === 'rent' ? this.end || null : null,
    };
  }

  async preview(): Promise<void> {
    if (this.mode === 'rent' && (!this.start || !this.end)) return this.say('Choose the rental dates first.', false);
    await this.run(async () => {
      const check = await this.ai.previewCart(this.input());
      if (check.ok) {
        this.proposal = check.proposal;
        this.say('', true);
      } else this.say(check.reason, false);
    });
  }

  async addToCart(): Promise<void> {
    if (!this.proposal) return;
    await this.run(async () => {
      const result = await this.ai.addToCart(this.input(), this.proposal!);
      this.say(result.message, result.confirmed);
      if (result.confirmed) this.open = null;
      this.proposal = null;
    });
  }

  async addToEvent(): Promise<void> {
    await this.run(async () => {
      const result = await this.ai.addToEvent(this.eventId, {
        label: this.card.title,
        category: this.card.category ?? '',
        quantity: Math.floor(Number(this.quantity)),
        notes: `Suggested by AI. Product: ${this.card.link}`,
      });
      this.say(result.message, result.confirmed);
      if (result.confirmed) this.open = null;
    });
  }

  private async run(step: () => Promise<void>): Promise<void> {
    this.busy = true;
    try {
      await step();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
    }
  }

  private reset(): void {
    this.proposal = null;
    this.message = '';
    this.quantity = 1;
  }

  private fail(e: unknown): void {
    this.say(e instanceof Error ? e.message : 'Something went wrong. Please try again.', false);
  }

  private say(message: string, ok: boolean): void {
    this.message = message;
    this.ok = ok;
  }
}
