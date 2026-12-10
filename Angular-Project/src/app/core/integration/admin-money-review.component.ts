import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { CompanyService } from '../data/company.service';
import { TransactionReportDataService } from '../services/transaction-report-data.service';
import { depositReview, depositTotals, refundOversight } from './money-oversight';
import type { DepositRow, RefundRow } from './money-oversight';

/**
 * /dashboard/admin/money-review: rental deposits (DFD AD28) and mock refunds (DFD AD39). Read-only: flagged items are handled by a
 * person with the supplier or the customer. Nothing here changes a payment, and no money is real.
 */
@Component({
  selector: 'app-admin-money-review',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.money-title' | t" [description]="'ui.money-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>

    <ng-container *ngIf="!loading && !error">
      <h2>{{ 'ui.money-deposits' | t }}</h2>
      <dl class="tool-stats">
        <div><dt>{{ 'ui.money-held' | t }}</dt><dd>{{ totals.held | money }}</dd></div>
        <div><dt>{{ 'ui.money-deducted' | t }}</dt><dd>{{ totals.deducted | money }}</dd></div>
        <div><dt>{{ 'ui.money-refunded' | t }}</dt><dd>{{ totals.refunded | money }}</dd></div>
        <div><dt>{{ 'ui.money-flagged' | t }}</dt><dd>{{ totals.flagged }}</dd></div>
      </dl>
      <p class="tool-empty" *ngIf="!deposits.length">{{ 'ui.money-no-deposits' | t }}</p>
      <div class="table-container" *ngIf="deposits.length" role="region" [attr.aria-label]="'ui.money-deposits' | t" tabindex="0">
        <table class="data-table">
          <thead><tr><th>{{ 'ui.ad-rental' | t }}</th><th>{{ 'ui.ad-supplier' | t }}</th><th>{{ 'ui.rfq-state' | t }}</th><th>{{ 'ui.money-deposit' | t }}</th><th>{{ 'ui.money-inspected' | t }}</th><th>{{ 'ui.money-deducted' | t }}</th><th>{{ 'ui.money-flags' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let d of deposits">
              <td>{{ d.label }}</td><td>{{ nameOf(d.companyId) }}</td><td>{{ d.status | tr }} · {{ d.depositStatus | tr }}</td><td>{{ d.deposit | money }}</td>
              <td>{{ (d.inspected ? 'ui.money-yes' : 'ui.money-no') | t }}</td><td>{{ d.deducted | money }}</td>
              <td><span *ngFor="let f of d.flags">{{ ('ui.money-flag-' + f) | t }}. </span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-muted">{{ 'ui.money-dispute-note' | t }}</p>

      <h2>{{ 'ui.money-refunds' | t }}</h2>
      <p class="tool-empty" *ngIf="!refunds.length">{{ 'ui.money-no-refunds' | t }}</p>
      <article class="card card-body" *ngFor="let r of refunds">
        <h3>{{ (r.kind === 'order' ? 'ui.ad-order' : 'ui.ad-rental') | t }} {{ r.label }} · {{ r.status | tr }}</h3>
        <p>{{ 'ui.money-paid' | t }} {{ r.paid | money }} · {{ 'ui.money-refunded' | t }} {{ r.refunded | money }}</p>
        <ul><li *ngFor="let x of r.refunds">{{ x.amount | money }} · {{ (x.reason || '—') | tr }}<span *ngIf="x.at"> · {{ x.at | date:'medium' }}</span></li></ul>
        <p *ngFor="let f of r.flags" class="status-block status-pending">{{ ('ui.money-flag-' + f) | t }}</p>
      </article>
      <p class="text-muted">{{ 'ui.money-limits' | t }}</p>
    </ng-container>
  `,
})
export class AdminMoneyReviewComponent implements OnInit {
  private readonly data = inject(TransactionReportDataService);
  private readonly companies = inject(CompanyService);

  loading = true;
  error = '';
  deposits: DepositRow[] = [];
  refunds: RefundRow[] = [];
  totals = { held: 0, deducted: 0, refunded: 0, flagged: 0 };
  names: Record<string, string> = {};

  nameOf(id: string): string { return this.names[id] ?? `#${id}`; }

  async ngOnInit(): Promise<void> {
    try {
      const [orders, rentals, companies] = await Promise.all([this.data.adminOrders(), this.data.adminRentals(), this.companies.listAll().catch(() => [])]);
      this.names = Object.fromEntries(companies.map((c) => [String(c.id), c.name]));
      this.deposits = depositReview(rentals.map((r) => ({ ...r, id: String(r.id), companyId: String(r.companyId) })));
      this.totals = depositTotals(this.deposits);
      this.refunds = refundOversight([
        ...orders.map((o) => ({ kind: 'order' as const, id: String(o.id), label: o.orderNumber || String(o.id), status: o.status, payment: o.payment })),
        ...rentals.map((r) => ({ kind: 'rental' as const, id: String(r.id), label: r.rentalNumber || String(r.id), status: r.status, payment: r.payment })),
      ]);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The records could not be loaded. Try again later.';
    } finally {
      this.loading = false;
    }
  }
}
