import { Component, Input, OnChanges, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AiService } from '../ai/services/ai.service';
import { AuthService } from '../auth/auth.service';
import { EventService } from '../../features/customer/events/services/event.service';
import type { CartLine } from '../models/cart.model';
import type { Product } from '../models/product.model';
import { SharedModule } from '../../shared/shared.module';
import { preCheckoutFindings, reviewPrompt } from './pre-checkout-review';
import type { ReviewFinding } from './pre-checkout-review';

/** Advisory checkout notes (DFD C48). Never blocks payment; the optional assistant explanation cannot use any tool. */
@Component({
  selector: 'app-pre-checkout-review',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="card card-body" *ngIf="findings.length" aria-labelledby="pcr-title">
      <h3 id="pcr-title">{{ 'ui.pcr-title' | t }}</h3>
      <p class="text-muted">{{ 'ui.pcr-hint' | t }}</p>
      <ul><li *ngFor="let f of findings">{{ f.message | tr }}</li></ul>
      <button type="button" class="btn btn-secondary" (click)="explain()" [disabled]="asking">{{ 'ui.pcr-ask' | t }}</button>
      <p *ngIf="asking" role="status">{{ 'common.loading' | t }}</p>
      <ul *ngIf="explanationSteps.length" dir="auto">
        <li *ngFor="let step of explanationSteps">{{ step }}</li>
      </ul>
      <p *ngIf="aiError" class="text-muted" role="status">{{ aiError | tr }}</p>
    </section>
  `,
})
export class PreCheckoutReviewComponent implements OnChanges {
  @Input() lines: { item: CartLine; product: Product; deposit: number }[] = [];
  @Input() eventIds: Record<string, string | null> = {};
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private hasEvents: boolean | null = null;
  explanation = '';
  aiError = '';
  asking = false;

  async ngOnChanges(): Promise<void> {
    this.explanation = '';
    if (this.hasEvents === null) {
      const id = this.auth.user()?.id;
      this.hasEvents = id ? (await firstValueFrom(this.events.getEvents(id)).catch(() => [])).length > 0 : false;
    }
  }

  /** Recomputed on every check so that linking an item to an event updates the notes at once. */
  get findings(): ReviewFinding[] {
    return preCheckoutFindings(this.lines.map(({ item, product, deposit }) => ({
      lineId: item.lineId, productId: item.productId, productName: product.name, mode: item.mode, quantity: item.quantity,
      companyId: String(product.companyId), startDate: item.rental?.startDate ?? null, deposit,
      stockForMode: item.mode === 'buy' ? product.stock.forSale : product.stock.forRent,
    })), this.eventIds, !!this.hasEvents);
  }

  get explanationSteps(): string[] {
    const lines = this.explanation.split(/\r?\n/).filter(line => line.trim());
    const steps = lines.length === 1 ? lines[0].split(/(?<=[.!??])\s+/) : lines;
    return steps.map(step => step.trim().replace(/^(?:[-*?]|\d+[.)])\s+/, '')).filter(Boolean);
  }

  async explain(): Promise<void> {
    if (this.asking || !this.findings.length) return;
    this.asking = true;
    this.aiError = '';
    try {
      // confirm always answers no: the explanation can never add to the cart, book or pay
      const reply = await this.ai.chat('assistant', reviewPrompt(this.findings), { confirm: async () => false });
      this.explanation = reply.text;
    } catch {
      this.aiError = 'The assistant is not available right now. The notes above are complete without it.';
    } finally {
      this.asking = false;
    }
  }
}
