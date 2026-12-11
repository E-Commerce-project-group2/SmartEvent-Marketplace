import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { AiService } from '../../../core/ai/services/ai.service';
import type { CartProposal, CartProposalInput } from '../../../core/integration/ai-cart-proposal';
import type { Block } from '../../../features/ai/forms/kit';

type CartBlock = Extract<Block, { kind: 'cart' }>;
type Line = CartBlock['lines'][number];

/**
 * AIF-32: the plan of the AI Smart Cart. The customer can remove lines; "Add all to cart" is the confirmation. Before anything is added,
 * every line is checked again against the real product (price, stock, dates). If one line fails or its price changed, nothing is added.
 */
@Component({
  selector: 'app-ai-cart-plan',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateTextPipe],
  template: `
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'Product' | tr }}</th><th scope="col">{{ 'Need' | tr }}</th><th scope="col">{{ 'Qty' | tr }}</th>
            <th scope="col">{{ 'Rent/Buy' | tr }}</th><th scope="col">{{ 'Unit JOD' | tr }}</th><th scope="col">{{ 'Total JOD' | tr }}</th><th scope="col"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let l of block.lines; let n = index">
            <td dir="auto"><a [routerLink]="'/products/' + l.productId">{{ l.name }}</a></td>
            <td>{{ l.category | tr }}<span *ngIf="l.priority === 'nice'"> ({{ 'optional' | tr }})</span></td>
            <td>{{ l.quantity }}</td>
            <td>{{ (l.mode === 'rent' ? 'Rent' : 'Buy') | tr }}</td>
            <td>{{ l.unitPrice }}</td>
            <td>{{ l.cost }}</td>
            <td><button type="button" [disabled]="busy || done" (click)="remove(n)">{{ 'Remove' | tr }}</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="sum" [class.over]="over">
      {{ ('Total' | tr) + ': ' + total + ' JOD' }}<ng-container *ngIf="block.budget !== null">{{ ' · ' + ('Budget' | tr) + ': ' + block.budget + ' JOD' }}</ng-container>
      <ng-container *ngIf="deposits > 0">{{ ' · ' + ('Refundable deposits, paid apart' | tr) + ': ' + deposits + ' JOD' }}</ng-container>
    </p>
    <p class="hint">{{ 'Totals include rent for the whole period and delivery fees. Checkout confirms delivery and deposits. Items already in your cart are not counted.' | tr }}</p>
    <p class="over" *ngIf="over">{{ 'The plan is over your budget, so it cannot be added. Remove items or raise the budget.' | tr }}</p>
    <ng-container *ngIf="isCustomer; else notCustomer">
      <button type="button" class="primary" *ngIf="!done" [disabled]="busy || over || !block.lines.length" (click)="addAll()">
        {{ (busy ? 'Adding…' : 'Add all to cart') | tr }}
      </button>
      <a *ngIf="added > 0" class="go" routerLink="/cart">{{ 'Open the cart' | tr }}</a>
    </ng-container>
    <ng-template #notCustomer><p class="hint">{{ 'Sign in as a customer to add these items to a cart.' | tr }}</p></ng-template>
    <p class="message" role="status" *ngIf="message" [class.ok]="ok">{{ message | tr }}</p>
    <ul class="results" *ngIf="results.length"><li *ngFor="let r of results" dir="auto">{{ r }}</li></ul>
  `,
  styles: [
    `
      .scroll { overflow-x: auto; }
      table { border-collapse: collapse; width: 100%; font-size: 13px; }
      th, td { border-bottom: 1px solid var(--border-color); padding: var(--space-2); text-align: start; vertical-align: top; }
      a { color: var(--primary); }
      .sum { font-weight: 600; margin: var(--space-3) 0 0; }
      .over { color: var(--danger, var(--warning)); }
      .hint { font-size: 12px; color: var(--text-muted); margin: var(--space-2) 0 0; }
      .message { margin: var(--space-2) 0 0; font-size: 13px; color: var(--warning); }
      .message.ok { color: var(--success); }
      .results { font-size: 12px; margin: var(--space-2) 0 0; }
      .go { margin-inline-start: var(--space-2); }
      button { margin-top: var(--space-2); padding: var(--space-1) var(--space-3); border: 1px solid var(--input-border); border-radius: var(--radius-control); background: var(--surface); cursor: pointer; }
      button.primary { background: var(--primary); color: var(--surface); border-color: var(--primary); padding: var(--space-2) var(--space-4); }
      button:disabled { opacity: 0.6; cursor: not-allowed; }
    `,
  ],
})
export class AiCartPlanComponent {
  @Input({ required: true }) block!: CartBlock;

  private readonly ai = inject(AiService);
  readonly isCustomer = inject(AuthService).user()?.role === 'customer';
  busy = false;
  done = false;
  added = 0;
  message = '';
  ok = false;
  results: string[] = [];

  get total(): number {
    return round(this.block.lines.reduce((sum, l) => sum + l.cost, 0));
  }
  get deposits(): number {
    return round(this.block.lines.reduce((sum, l) => sum + l.deposit, 0));
  }
  get over(): boolean {
    return this.block.budget !== null && this.total > this.block.budget;
  }

  remove(index: number): void {
    this.block.lines.splice(index, 1);
    this.message = '';
  }

  async addAll(): Promise<void> {
    if (this.over || !this.block.lines.length) return;
    this.busy = true;
    this.message = '';
    this.results = [];
    try {
      // 1. Check every line again. Nothing is added unless all lines still match what the customer sees.
      const checked: { line: Line; input: CartProposalInput; proposal: CartProposal }[] = [];
      for (const line of this.block.lines) {
        const input = inputOf(line, this.block.eventId);
        const check = await this.ai.previewCart(input);
        if (!check.ok) return this.say(`${line.name}: ${check.reason} Nothing was added.`, false);
        if (check.proposal.unitPrice !== line.unitPrice) return this.say(`The price of ${line.name} changed, so nothing was added. Run the plan again.`, false);
        checked.push({ line, input, proposal: check.proposal });
      }
      // 2. Add them one by one and report each answer of the cart.
      for (const { line, input, proposal } of checked) {
        const result = await this.ai.addToCart(input, proposal);
        this.results.push(result.confirmed ? `${line.quantity} x ${line.name}: added.` : `${line.name}: ${result.message}`);
        if (result.confirmed) this.added++;
      }
      this.done = this.added === checked.length;
      this.say(this.done ? 'Every item was added to your cart.' : `${this.added} of ${checked.length} items were added. See the list below.`, this.done);
    } catch (e) {
      this.say(e instanceof Error ? e.message : 'Something went wrong. Please try again.', false);
    } finally {
      this.busy = false;
    }
  }

  private say(message: string, ok: boolean): void {
    this.message = message;
    this.ok = ok;
  }
}

function inputOf(line: Line, eventId: string): CartProposalInput {
  return {
    productId: line.productId,
    mode: line.mode,
    quantity: line.quantity,
    startDate: line.mode === 'rent' ? line.startDate : null,
    endDate: line.mode === 'rent' ? line.endDate : null,
    eventId: eventId || null,
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
