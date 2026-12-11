import { Component, OnInit, inject } from '@angular/core';
import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import { SharedModule } from '../../shared/shared.module';
import { ProductService } from '../services/product.service';
import { ServiceCatalogService } from '../services/service-catalog.service';
import type { Product } from '../models/product.model';
import type { ServiceRecord } from '../models/service.model';
import { quoteFulfillmentProblem } from './quote-fulfillment';
import { canQuoteProblem, latestQuote, myQuotes, quoteDraftErrors, quoteTotal, supplierStatus } from './supplier-rfq';
import type { QuoteDraft, SupplierRfqStatus } from './supplier-rfq';
import { SupplierRfqService } from './supplier-rfq.service';

interface UiLine {
  itemId: string;
  offeredQuantity: number;
  unitPrice: number;
  kind: '' | 'purchase' | 'rental' | 'service';
  productId: string;
  serviceId: string;
  packageId: string;
  rentStart: string;
  rentEnd: string;
}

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
  styleUrls: ['../../features/service-provider/provider-pages-theme.css', '../../features/service-provider/provider-headings-theme.css'],
  template: `
    <main class="page-container supplier-rfq-page">
    <app-page-header class="provider-page-heading" [title]="'ui.rfq-title' | t" [description]="'ui.rfq-subtitle' | t"></app-page-header>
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
        <p *ngFor="let q of row.history">v{{ q.version }} · {{ total(q) | money }} · {{ 'ui.rfq-valid-until' | t }} {{ q.validUntil | date:'mediumDate' }}<span *ngIf="q.id === row.request.acceptedQuoteId"> · {{ 'ui.rfq-accepted' | t }}</span><span *ngIf="textOnly(q)"> · {{ 'Text-only offer: it needs a new version with listing and booking details' | tr }}</span><span *ngIf="q.fulfillment as f"> · {{ f.eventType }} {{ f.schedule.date }} {{ f.schedule.startTime }}–{{ f.schedule.endTime }}, {{ f.guests }} {{ 'guests' | tr }}, {{ f.location.city }}</span></p>
      </details>

      <button type="button" class="btn btn-primary" *ngIf="!blocked(row) && openId !== row.request.id" (click)="open(row)">
        {{ (row.latest ? 'ui.rfq-send-revised' : 'ui.rfq-send-quote') | t }}
      </button>

      <form *ngIf="openId === row.request.id" (ngSubmit)="submit(row)" class="stack">
        <fieldset *ngFor="let line of lines; let i = index">
          <legend>{{ nameOf(row, line.itemId) }}</legend>
          <label>{{ 'Offer type' | tr }}
            <select [name]="'kind' + i" [(ngModel)]="line.kind" (ngModelChange)="line.productId = ''; line.serviceId = ''; line.packageId = ''">
              <option value="">{{ 'Choose…' | tr }}</option>
              <option value="purchase">{{ 'Purchase (equipment)' | tr }}</option>
              <option value="rental">{{ 'Equipment rental' | tr }}</option>
              <option value="service">{{ 'Service booking' | tr }}</option>
            </select>
          </label>
          <span class="error" *ngIf="errors['kind-' + line.itemId]">{{ errors['kind-' + line.itemId] | tr }}</span>
          <label *ngIf="line.kind === 'purchase' || line.kind === 'rental'">{{ 'Your product' | tr }}
            <select [name]="'product' + i" [(ngModel)]="line.productId">
              <option value="">{{ 'Choose…' | tr }}</option>
              <option *ngFor="let p of productsFor(line.kind)" [value]="p.id">{{ p.name }}</option>
            </select>
          </label>
          <ng-container *ngIf="line.kind === 'rental'">
            <label>{{ 'Rental starts' | tr }} <input type="date" [name]="'rs' + i" [(ngModel)]="line.rentStart" /></label>
            <label>{{ 'Rental ends' | tr }} <input type="date" [name]="'re' + i" [(ngModel)]="line.rentEnd" /></label>
            <span class="error" *ngIf="errors['period-' + line.itemId]">{{ errors['period-' + line.itemId] | tr }}</span>
          </ng-container>
          <ng-container *ngIf="line.kind === 'service'">
            <label>{{ 'Your service' | tr }}
              <select [name]="'service' + i" [(ngModel)]="line.serviceId" (ngModelChange)="line.packageId = ''">
                <option value="">{{ 'Choose…' | tr }}</option>
                <option *ngFor="let sv of services" [value]="sv.id">{{ sv.name }}</option>
              </select>
            </label>
            <label *ngIf="packagesOf(line.serviceId).length">{{ 'Package' | tr }}
              <select [name]="'package' + i" [(ngModel)]="line.packageId">
                <option value="">{{ 'Choose…' | tr }}</option>
                <option *ngFor="let pk of packagesOf(line.serviceId)" [value]="pk.id">{{ pk.name }}</option>
              </select>
            </label>
            <span class="error" *ngIf="errors['package-' + line.itemId]">{{ errors['package-' + line.itemId] | tr }}</span>
          </ng-container>
          <span class="error" *ngIf="errors['listing-' + line.itemId]">{{ errors['listing-' + line.itemId] | tr }}</span>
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
        <fieldset *ngIf="hasService()">
          <legend>{{ 'Booking details' | tr }}</legend>
          <label>{{ 'Event type' | tr }} <input name="fEvent" maxlength="60" [(ngModel)]="ful.eventType" /></label>
          <label>{{ 'Date' | tr }} <input type="date" name="fDate" [(ngModel)]="ful.date" /></label>
          <label>{{ 'From' | tr }} <input type="time" name="fStart" [(ngModel)]="ful.startTime" /></label>
          <label>{{ 'To' | tr }} <input type="time" name="fEnd" [(ngModel)]="ful.endTime" /></label>
          <label>{{ 'Guests' | tr }} <input type="number" min="1" name="fGuests" [(ngModel)]="ful.guests" /></label>
          <label>{{ 'Address' | tr }} <input name="fAddress" maxlength="160" [(ngModel)]="ful.address" /></label>
          <label>{{ 'City' | tr }} <input name="fCity" maxlength="60" [(ngModel)]="ful.city" /></label>
          <label>{{ 'Notes (optional)' | tr }} <textarea name="fNotes" rows="2" maxlength="500" [(ngModel)]="ful.notes"></textarea></label>
          <span class="error" *ngIf="errors['fulfillment']">{{ errors['fulfillment'] | tr }}</span>
        </fieldset>
        <label>{{ 'Delivery fee in JOD, once for the whole offer (optional)' | tr }} <input type="number" min="0" step="0.001" name="deliveryFee" [(ngModel)]="deliveryFee" /></label>
        <span class="error" *ngIf="errors['deliveryFee']">{{ errors['deliveryFee'] | tr }}</span>
        <label *ngIf="hasRental()">{{ 'Refundable rental deposit in JOD, not part of the total (optional)' | tr }} <input type="number" min="0" step="0.001" name="deposit" [(ngModel)]="deposit" /></label>
        <span class="error" *ngIf="errors['deposit']">{{ errors['deposit'] | tr }}</span>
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
    </main>
  `,
})
export class SupplierRfqComponent implements OnInit {
  private readonly svc = inject(SupplierRfqService);
  private readonly productsApi = inject(ProductService);
  private readonly servicesApi = inject(ServiceCatalogService);
  products: Product[] = [];
  services: ServiceRecord[] = [];
  lines: UiLine[] = [];
  ful = { eventType: '', date: '', startTime: '', endTime: '', guests: 1, address: '', city: '', notes: '' };
  deliveryFee: number | null = null;
  deposit: number | null = null;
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
    void this.loadListings();
    this.lines = row.request.items.map((item) => {
      const prev = last?.items.find((i) => i.itemId === item.itemId);
      return {
        itemId: item.itemId, offeredQuantity: prev?.offeredQuantity ?? item.quantity, unitPrice: prev?.unitPrice ?? 0,
        kind: prev?.kind ?? '', productId: prev?.productId ?? '', serviceId: prev?.serviceId ?? '', packageId: prev?.packageId ?? '',
        rentStart: prev?.rentalPeriod?.startDate ?? '', rentEnd: prev?.rentalPeriod?.endDate ?? '',
      };
    });
    const f = last?.fulfillment;
    this.ful = f ? { eventType: f.eventType, date: f.schedule.date, startTime: f.schedule.startTime, endTime: f.schedule.endTime, guests: f.guests, address: f.location.address, city: f.location.city, notes: f.notes ?? '' }
      : { eventType: '', date: '', startTime: '', endTime: '', guests: 1, address: '', city: '', notes: '' };
    this.deliveryFee = last?.deliveryFee ?? null;
    this.deposit = last?.deposit ?? null;
    this.draft = {
      lines: [],
      terms: last?.terms ?? '',
      validUntil: row.request.expiresAt.slice(0, 16),
    };
  }

  private async loadListings(): Promise<void> {
    try {
      const [products, services] = await Promise.all([this.productsApi.list(), this.servicesApi.listByCompany(this.companyId)]);
      this.products = products.filter((p) => String(p.companyId) === this.companyId && p.status === 'published');
      this.services = services.filter((sv) => sv.status === 'published');
    } catch {
      this.saveError = 'Your products and services could not be loaded. Close and try again.';
    }
  }

  productsFor(kind: string): Product[] {
    return this.products.filter((p) => (kind === 'purchase' ? p.offerType !== 'rent' && !!p.sale : p.offerType !== 'sale' && !!p.rental));
  }

  packagesOf(serviceId: string): { id: string; name: string }[] {
    return this.services.find((sv) => String(sv.id) === String(serviceId))?.packages ?? [];
  }

  hasService(): boolean {
    return this.lines.some((l) => l.kind === 'service' && Number(l.offeredQuantity) > 0);
  }

  hasRental(): boolean {
    return this.lines.some((l) => l.kind === 'rental' && Number(l.offeredQuantity) > 0);
  }

  textOnly(q: SupplierQuote): boolean {
    return !!quoteFulfillmentProblem(q);
  }

  draftTotal(): number {
    return Math.round((this.lines.reduce((s, l) => s + (Number(l.offeredQuantity) || 0) * (Number(l.unitPrice) || 0), 0) + (Number(this.deliveryFee) || 0)) * 1000) / 1000;
  }

  private fulfillmentDraft(): QuoteDraft['fulfillment'] {
    const line = this.lines.find((l) => l.kind === 'service' && Number(l.offeredQuantity) > 0)!;
    return {
      serviceId: line.serviceId, packageId: line.packageId || null, eventType: this.ful.eventType.trim(),
      schedule: { date: this.ful.date, startTime: this.ful.startTime, endTime: this.ful.endTime },
      guests: Number(this.ful.guests), location: { address: this.ful.address.trim(), city: this.ful.city.trim() },
      ...(this.ful.notes.trim() ? { notes: this.ful.notes.trim() } : {}),
    };
  }

  async submit(row: Row): Promise<void> {
    const draft: QuoteDraft = {
      lines: this.lines.map((l) => ({
        itemId: l.itemId, offeredQuantity: Number(l.offeredQuantity), unitPrice: Number(l.unitPrice), kind: l.kind,
        productId: l.productId, serviceId: l.serviceId, packageId: l.packageId || null,
        rentalPeriod: l.kind === 'rental' ? { startDate: l.rentStart, endDate: l.rentEnd } : null,
      })),
      ...(this.hasService() ? { fulfillment: this.fulfillmentDraft() } : {}),
      deliveryFee: this.deliveryFee === null || this.deliveryFee === undefined || String(this.deliveryFee) === '' ? undefined : Number(this.deliveryFee),
      deposit: this.deposit === null || this.deposit === undefined || String(this.deposit) === '' ? undefined : Number(this.deposit),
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
