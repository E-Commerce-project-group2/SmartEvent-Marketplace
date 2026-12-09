import { Component, OnInit, inject } from '@angular/core';
import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import { SharedModule } from '../../shared/shared.module';
import { canQuoteProblem, latestQuote, myQuotes, quoteDraftErrors, quoteTotal, supplierStatus } from './supplier-rfq';
import type { QuoteDraft, SupplierRfqStatus } from './supplier-rfq';
import { SupplierRfqService } from './supplier-rfq.service';

interface Row {
  request: QuoteRequest;
  status: SupplierRfqStatus;
  latest: SupplierQuote | null;
  history: SupplierQuote[];
}

/** Supplier page (equipment company or service provider): RFQs sent to this company, quote and revise (DFD O35–O38, SP12–SP13). */
@Component({
  selector: 'app-supplier-rfq',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.rfq-title' | t" [description]="'ui.rfq-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p *ngIf="loadError" class="error" role="alert">{{ loadError | tr }}</p>
    <p *ngIf="!loading && !loadError && !rows.length" class="text-muted">{{ 'ui.rfq-none' | t }}</p>

    <article class="card card-body" *ngFor="let row of rows">
      <h3>{{ 'ui.rfq-request' | t }} #{{ row.request.id }} · <span class="badge">{{ statusKey(row.status) | t }}</span></h3>
      <p class="text-muted">{{ 'ui.rfq-expires' | t }} {{ row.request.expiresAt | date:'medium' }}</p>
      <table class="table">
        <thead><tr><th>{{ 'ui.rfq-item' | t }}</th><th>{{ 'ui.rfq-asked' | t }}</th><th>{{ 'ui.rfq-notes' | t }}</th></tr></thead>
        <tbody><tr *ngFor="let item of row.request.items"><td>{{ item.name }}</td><td>{{ item.quantity }} {{ item.unit }}</td><td>{{ item.notes || '—' }}</td></tr></tbody>
      </table>

      <div *ngIf="row.latest?.revisionRequest as rev" class="notice" role="status">
        <strong>{{ 'ui.rfq-revision-asked' | t }}</strong> {{ rev.message }}
      </div>

      <details *ngIf="row.history.length">
        <summary>{{ 'ui.rfq-your-quotes' | t }} ({{ row.history.length }})</summary>
        <p *ngFor="let q of row.history">v{{ q.version }} · {{ total(q) | money }} · {{ 'ui.rfq-valid-until' | t }} {{ q.validUntil | date:'mediumDate' }}<span *ngIf="q.id === row.request.acceptedQuoteId"> · {{ 'ui.rfq-accepted' | t }}</span></p>
      </details>

      <button type="button" class="btn btn-primary" *ngIf="!blocked(row) && openId !== row.request.id" (click)="open(row)">
        {{ (row.latest ? 'ui.rfq-send-revised' : 'ui.rfq-send-quote') | t }}
      </button>

      <form *ngIf="openId === row.request.id" (ngSubmit)="submit(row)" class="stack">
        <fieldset *ngFor="let line of draft.lines; let i = index">
          <legend>{{ nameOf(row, line.itemId) }}</legend>
          <label>{{ 'ui.rfq-offered-qty' | t }}
            <input type="number" min="0" step="1" [name]="'qty' + i" [(ngModel)]="line.offeredQuantity" />
          </label>
          <span class="error" *ngIf="errors['qty-' + line.itemId]">{{ errors['qty-' + line.itemId] | tr }}</span>
          <label>{{ 'ui.rfq-unit-price' | t }}
            <input type="number" min="0" step="0.001" [name]="'price' + i" [(ngModel)]="line.unitPrice" />
          </label>
          <span class="error" *ngIf="errors['price-' + line.itemId]">{{ errors['price-' + line.itemId] | tr }}</span>
        </fieldset>
        <p class="text-muted">{{ 'ui.rfq-zero-hint' | t }}</p>
        <span class="error" *ngIf="errors['lines']">{{ errors['lines'] | tr }}</span>
        <label>{{ 'ui.rfq-terms' | t }}
          <textarea name="terms" rows="3" maxlength="1000" [(ngModel)]="draft.terms"></textarea>
        </label>
        <span class="error" *ngIf="errors['terms']">{{ errors['terms'] | tr }}</span>
        <label>{{ 'ui.rfq-valid-until' | t }}
          <input type="datetime-local" name="validUntil" [(ngModel)]="draft.validUntil" />
        </label>
        <span class="error" *ngIf="errors['validUntil']">{{ errors['validUntil'] | tr }}</span>
        <p><strong>{{ 'ui.rfq-total' | t }}</strong> {{ draftTotal() | money }}</p>
        <p *ngIf="saveError" class="error" role="alert">{{ saveError | tr }}</p>
        <button type="submit" class="btn btn-primary" [disabled]="saving">{{ 'ui.rfq-submit' | t }}</button>
        <button type="button" class="btn" (click)="openId = ''">{{ 'common.cancel' | t }}</button>
      </form>
      <p *ngIf="blocked(row)" class="text-muted">{{ blocked(row) | tr }}</p>
    </article>
  `,
})
export class SupplierRfqComponent implements OnInit {
  private readonly svc = inject(SupplierRfqService);
  rows: Row[] = [];
  companyId = '';
  loading = false;
  loadError = '';
  openId = '';
  draft: QuoteDraft = { lines: [], terms: '', validUntil: '' };
  errors: Record<string, string> = {};
  saving = false;
  saveError = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const { companyId, requests } = await this.svc.forMyCompany();
      this.companyId = companyId;
      this.rows = requests.map((request) => ({ request, status: supplierStatus(request, companyId), latest: latestQuote(request, companyId), history: myQuotes(request, companyId) }));
      this.loadError = '';
    } catch (e) {
      this.loadError = e instanceof Error ? e.message : 'Quote requests could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  statusKey(status: SupplierRfqStatus): string {
    return `ui.rfq-status-${status}`;
  }

  blocked(row: Row): string {
    return canQuoteProblem(row.request, this.companyId);
  }

  nameOf(row: Row, itemId: string): string {
    return row.request.items.find((i) => i.itemId === itemId)?.name ?? itemId;
  }

  total(q: SupplierQuote): number {
    return quoteTotal(q);
  }

  open(row: Row): void {
    const last = row.latest;
    this.openId = row.request.id;
    this.errors = {};
    this.saveError = '';
    this.draft = {
      lines: row.request.items.map((item) => {
        const prev = last?.items.find((i) => i.itemId === item.itemId);
        return { itemId: item.itemId, offeredQuantity: prev?.offeredQuantity ?? item.quantity, unitPrice: prev?.unitPrice ?? 0 };
      }),
      terms: last?.terms ?? '',
      validUntil: row.request.expiresAt.slice(0, 16),
    };
  }

  draftTotal(): number {
    return Math.round(this.draft.lines.reduce((s, l) => s + (Number(l.offeredQuantity) || 0) * (Number(l.unitPrice) || 0), 0) * 1000) / 1000;
  }

  async submit(row: Row): Promise<void> {
    const draft: QuoteDraft = {
      lines: this.draft.lines.map((l) => ({ itemId: l.itemId, offeredQuantity: Number(l.offeredQuantity), unitPrice: Number(l.unitPrice) })),
      terms: this.draft.terms,
      validUntil: this.draft.validUntil ? new Date(this.draft.validUntil).toISOString() : '',
    };
    this.errors = quoteDraftErrors(row.request, draft);
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    this.saveError = '';
    try {
      await this.svc.submitQuote(row.request.id, draft);
      this.openId = '';
      await this.load();
    } catch (e) {
      this.saveError = e instanceof Error ? e.message : 'The quote was not saved. Refresh and try again.';
    } finally {
      this.saving = false;
    }
  }
}
