import { Component, OnInit, inject } from '@angular/core';
import { AdminTransactionsService } from '../../features/admin/admin-transactions.service';
import { SharedModule } from '../../shared/shared.module';
import { AiService } from '../ai/services/ai.service';
import { BookingService } from '../services/booking.service';
import { DeliveryCycleService } from './delivery-cycle.service';
import { platformRisks, riskCounts, riskPrompt } from './platform-risk';
import type { RiskItem, RiskLevel } from './platform-risk';

interface SummaryLine {
  kind: RiskLevel | 'priority' | 'bullet' | 'paragraph';
  text: string;
}

function summaryLines(text: string): SummaryLine[] {
  return text.split(/\r?\n/).flatMap((raw): SummaryLine[] => {
    const line = raw.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, bold, emphasis) => bold ?? emphasis);
    const bullet = /^(?:[-*•]|\d+[.)])\s+/.exec(line);
    const content = line.slice(bullet?.[0].length ?? 0).trim();
    if (!content) return [];
    const level = /^(?:\[\s*(high|medium|low)(?:\s+risk)?\s*\]\s*[:：]?|(high|medium|low)(?:\s+risk)?\s*[:：–—-])\s*/i.exec(content);
    if (level) {
      return [{ kind: (level[1] || level[2]).toLowerCase() as RiskLevel, text: content.slice(level[0].length) }];
    }
    const priority = /^(?:priority|next steps?|الأولوية|الخطوة التالية)\s*[:：]\s*/i.exec(content);
    if (priority) return [{ kind: 'priority', text: content.slice(priority[0].length) }];
    return [{ kind: bullet ? 'bullet' : 'paragraph', text: content }];
  });
}

/**
 * /dashboard/admin/risks (DFD AD50): risks computed in TypeScript from orders, rentals, bookings and shipments.
 * Read-only: the page never cancels, pays or changes an account. The AI summary is optional and cannot call tools.
 */
@Component({
  selector: 'app-admin-risks',
  standalone: true,
  imports: [SharedModule],
  styleUrl: './admin-risks-summary.css',
  template: `
    <app-page-header [title]="'ui.risk-title' | t" [description]="'ui.risk-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="status-block status-pending" *ngFor="let w of partial" role="alert">{{ w | tr }}</p>

    <ng-container *ngIf="!loading && !error">
      <dl class="tool-stats">
        <div><dt>{{ 'ui.risk-high' | t }}</dt><dd>{{ counts.high }}</dd></div>
        <div><dt>{{ 'ui.risk-medium' | t }}</dt><dd>{{ counts.medium }}</dd></div>
        <div><dt>{{ 'ui.risk-low' | t }}</dt><dd>{{ counts.low }}</dd></div>
      </dl>

      <div class="tool-filter">
        <label>{{ 'ui.risk-filter' | t }}
          <select [(ngModel)]="level" name="level">
            <option value="all">{{ 'ui.risk-all' | t }}</option>
            <option value="high">{{ 'ui.risk-high' | t }}</option>
            <option value="medium">{{ 'ui.risk-medium' | t }}</option>
            <option value="low">{{ 'ui.risk-low' | t }}</option>
          </select>
        </label>
      </div>

      <p class="tool-empty" *ngIf="!shown.length">{{ 'ui.risk-none' | t }}</p>
      <article class="card card-body" *ngFor="let r of shown">
        <h3>{{ ('ui.risk-' + r.level) | t }} · {{ $any(r.kind) | tr }} {{ r.label }}<span *ngIf="r.date"> · {{ r.date }}</span></h3>
        <p>{{ r.reason | tr }}</p>
        <p><strong>{{ 'ui.risk-proposed' | t }}</strong> {{ r.action | tr }}</p>
      </article>

      <section class="risk-summary" *ngIf="risks.length" aria-labelledby="risk-summary-title">
        <header class="summary-heading">
          <h2 id="risk-summary-title">{{ 'ui.risk-ai-title' | t }}</h2>
          <button type="button" class="btn btn-primary" (click)="explain()" [disabled]="asking">{{ 'ui.risk-ai-ask' | t }}</button>
        </header>
        <div aria-live="polite" [attr.aria-busy]="asking">
          <p class="summary-feedback" *ngIf="asking">{{ 'common.loading' | t }}</p>
          <p class="summary-feedback" *ngIf="aiError" role="alert">{{ aiError | tr }}</p>
          <div class="summary-results" *ngIf="summary.length">
            @for (line of summary; track $index) {
              @switch (line.kind) {
                @case ('paragraph') { <p class="summary-text" dir="auto">{{ line.text }}</p> }
                @case ('bullet') { <p class="summary-text summary-bullet" dir="auto">{{ line.text }}</p> }
                @case ('priority') {
                  <div class="summary-priority">
                    <h3>{{ 'ui.risk-ai-priority' | t }}</h3>
                    <p dir="auto">{{ line.text }}</p>
                  </div>
                }
                @default {
                  <div class="summary-finding">
                    <span class="summary-level" [attr.data-level]="line.kind">{{ ('ui.risk-' + line.kind) | t }}</span>
                    <p dir="auto">{{ line.text }}</p>
                  </div>
                }
              }
            }
          </div>
        </div>
      </section>

      <p class="text-muted">{{ 'ui.risk-limits' | t }}</p>
    </ng-container>
  `,
})
export class AdminRisksComponent implements OnInit {
  private readonly transactions = inject(AdminTransactionsService);
  private readonly bookings = inject(BookingService);
  private readonly delivery = inject(DeliveryCycleService);
  private readonly ai = inject(AiService);

  loading = true;
  error = '';
  /** Sources that failed to load: their risks are missing, and the page says so instead of showing fewer risks silently. */
  partial: string[] = [];
  risks: RiskItem[] = [];
  counts: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 };
  level: RiskLevel | 'all' = 'all';
  asking = false;
  aiError = '';
  summary: SummaryLine[] = [];

  get shown(): RiskItem[] {
    return this.level === 'all' ? this.risks : this.risks.filter((r) => r.level === this.level);
  }

  async ngOnInit(): Promise<void> {
    try {
      const [rows, bookings, delivery] = await Promise.all([
        this.transactions.list(),
        this.bookings.list().catch(() => { this.partial.push('Bookings could not be loaded, so booking risks are missing.'); return []; }),
        this.delivery.allForAdmin().catch(() => { this.partial.push('Deliveries could not be loaded, so delivery risks are missing.'); return { contracts: [], shipments: [] }; }),
      ]);
      this.risks = platformRisks(rows, bookings, delivery.shipments, new Date());
      this.counts = riskCounts(this.risks);
    } catch {
      this.error = 'The records could not be loaded. Try again later.';
    } finally {
      this.loading = false;
    }
  }

  async explain(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    this.aiError = '';
    try {
      // confirm always answers no: the summary can never cancel, pay or change anything
      const format = 'Start each bullet with [high], [medium] or [low]. End with a line beginning Priority:. Omit the introduction.';
      const reply = await this.ai.chat('assistant', format + '\n\n' + riskPrompt(this.risks), { confirm: async () => false });
      this.summary = summaryLines(reply.text);
    } catch {
      this.aiError = 'The assistant is not available right now. The list above is complete without it.';
    } finally {
      this.asking = false;
    }
  }
}
