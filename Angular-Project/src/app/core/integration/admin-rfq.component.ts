import { Component, OnInit, inject } from '@angular/core';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';
import { SharedModule } from '../../shared/shared.module';
import { quoteTotal, rfqSummary } from './supplier-rfq';
import { SupplierRfqService } from './supplier-rfq.service';

/** Admin page: read-only oversight of every RFQ and its quote versions (DFD AD26). Quote amounts stay private to the parties elsewhere. */
@Component({
  selector: 'app-admin-rfq',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.rfq-admin-title' | t" [description]="'ui.rfq-admin-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p *ngIf="loadError" class="error" role="alert">{{ loadError | tr }}</p>
    <p *ngIf="!loading && !loadError && !rows.length" class="tool-empty">{{ 'ui.rfq-none-admin' | t }}</p>
    <div class="table-container" *ngIf="rows.length" role="region" [attr.aria-label]="'ui.rfq-admin-title' | t" tabindex="0">
      <table class="data-table">
        <thead>
          <tr>
            <th>{{ 'ui.rfq-request' | t }}</th><th>{{ 'ui.rfq-event' | t }}</th><th>{{ 'ui.rfq-state' | t }}</th>
            <th>{{ 'ui.rfq-invited' | t }}</th><th>{{ 'ui.rfq-responded' | t }}</th><th>{{ 'ui.rfq-versions' | t }}</th>
            <th>{{ 'ui.rfq-open-revisions' | t }}</th><th>{{ 'ui.rfq-accepted-total' | t }}</th><th>{{ 'ui.rfq-expires' | t }}</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let r of rows">
            <td>#{{ r.request.id }}</td>
            <td>{{ r.request.eventId }}</td>
            <td>{{ r.summary.state | tr }}</td>
            <td>{{ r.summary.invited }}</td>
            <td>{{ r.summary.responded }}</td>
            <td>{{ r.summary.versions }}</td>
            <td>{{ r.summary.openRevisions }}</td>
            <td>{{ r.accepted === null ? '—' : (r.accepted | money) }}</td>
            <td>{{ r.request.expiresAt | date:'medium' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `,
})
export class AdminRfqComponent implements OnInit {
  private readonly svc = inject(SupplierRfqService);
  rows: { request: QuoteRequest; summary: ReturnType<typeof rfqSummary>; accepted: number | null }[] = [];
  loading = false;
  loadError = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const requests = await this.svc.allForAdmin();
      this.rows = requests.map((request) => {
        const won = request.acceptedQuoteId ? request.quotes.find((q) => q.id === request.acceptedQuoteId) : undefined;
        return { request, summary: rfqSummary(request), accepted: won ? quoteTotal(won) : null };
      });
      this.loadError = '';
    } catch (e) {
      this.loadError = e instanceof Error ? e.message : 'Quote requests could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
