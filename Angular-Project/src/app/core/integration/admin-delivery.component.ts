import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { CompanyService } from '../data/company.service';
import type { DeliveryContract } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import { DeliveryTripsService } from './delivery-trips.service';
import type { SettlementStatement } from './delivery-trips';
import { contractAttention, deliveryReport, openExceptions } from './delivery-report';
import type { DeliveryReport } from './delivery-report';

/**
 * Admin delivery oversight (DFD AD30–AD36, AD41): contracts, shipments by status, return legs, open exceptions.
 * Read-only except one action: closing a reported exception with a resolution note (the report itself is kept).
 * The admin does not move shipments or change contract terms: those belong to the supplier and the provider.
 */
@Component({
  selector: 'app-admin-delivery',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.ad-title' | t" [description]="'ui.ad-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>

    <ng-container *ngIf="report">
      <h2>{{ 'ui.dr-title' | t }}</h2>
      <dl class="tool-stats">
        <div><dt>{{ 'ui.dr-shipments' | t }}</dt><dd>{{ report.shipments }}</dd></div>
        <div><dt>{{ 'ui.dr-open' | t }}</dt><dd>{{ report.open }}</dd></div>
        <div><dt>{{ 'ui.dr-delivered' | t }}</dt><dd>{{ report.delivered }}</dd></div>
        <div><dt>{{ 'ui.dr-failed' | t }}</dt><dd>{{ report.failed }}</dd></div>
        <div><dt>{{ 'ui.dr-return-legs' | t }}</dt><dd>{{ report.returnLegs }}</dd></div>
        <div><dt>{{ 'ui.dr-open-exceptions' | t }}</dt><dd>{{ report.openExceptions }}</dd></div>
        <div><dt>{{ 'ui.dr-quoted-fees' | t }}</dt><dd>{{ report.quotedFees | money }}</dd></div>
        <div><dt>{{ 'ui.dr-unquoted' | t }}</dt><dd>{{ report.unquotedLegs }}</dd></div>
      </dl>

      <h2>{{ 'ui.ad-exceptions' | t }}</h2>
      <p class="tool-empty" *ngIf="!exceptions.length">{{ 'ui.ad-no-exceptions' | t }}</p>
      <article class="card card-body" *ngFor="let s of exceptions">
        <h3>{{ s['shipmentNumber'] || s['id'] }} · {{ $any(s['status']) | tr }} · {{ $any(s['legType']) | tr }}</h3>
        <p>{{ nameOf(s['supplierCompanyId']) }} → {{ nameOf(s['deliveryProviderCompanyId']) }}</p>
        <p><strong>{{ ex(s)['code'] }}</strong> {{ ex(s)['reason'] }} · {{ $any(ex(s)['reportedAt']) | date:'medium' }}</p>
        <label>{{ 'ui.ad-resolution' | t }}
          <textarea class="form-control" rows="2" maxlength="500" [name]="'n' + s['id']" [(ngModel)]="notes[$any(s['id'])]"></textarea>
        </label>
        <button type="button" class="btn btn-primary" (click)="resolve(s)" [disabled]="busy">{{ 'ui.ad-resolve' | t }}</button>
      </article>

      <h2>{{ 'del.contracts' | t }}</h2>
      <p class="text-muted" *ngIf="stale.length">{{ 'ui.ad-stale' | t }} {{ stale.length }}</p>
      <p class="text-muted" *ngIf="unused.length">{{ 'ui.ad-unused' | t }} {{ unused.length }}</p>
      <div class="table-container" *ngIf="contracts.length" role="region" [attr.aria-label]="'del.contracts' | t" tabindex="0">
        <table class="data-table">
          <thead><tr><th>{{ 'ui.ad-supplier' | t }}</th><th>{{ 'del.provider' | t }}</th><th>{{ 'ui.ad-areas' | t }}</th><th>{{ 'ui.ad-fee' | t }}</th><th>{{ 'ui.rfq-state' | t }}</th><th>{{ 'ui.ad-created' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let c of contracts">
              <td>{{ nameOf(c.supplierCompanyId) }}</td>
              <td>{{ nameOf(c.deliveryProviderCompanyId) }}</td>
              <td>{{ c.serviceAreas.join(', ') }}</td>
              <td>{{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | money) }} · {{ c.feePayer ? (('del.payer.' + c.feePayer) | t) : ('del.payerOpen' | t) }}</td>
              <td>{{ ('del.status.' + c.status) | t }}<span *ngIf="c.endReason"> · {{ c.endReason }}</span></td>
              <td>{{ c.createdAt | date:'mediumDate' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>{{ 'ui.ad-shipments' | t }}</h2>
      <div class="table-container" *ngIf="shipments.length" role="region" [attr.aria-label]="'ui.ad-shipments' | t" tabindex="0">
        <table class="data-table">
          <thead><tr><th>#</th><th>{{ 'ui.ad-source' | t }}</th><th>{{ 'ui.ad-leg' | t }}</th><th>{{ 'ui.ad-supplier' | t }}</th><th>{{ 'del.provider' | t }}</th><th>{{ 'ui.rfq-state' | t }}</th><th>{{ 'ui.ad-updated' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let s of shipments">
              <td>{{ s['shipmentNumber'] || s['id'] }}</td>
              <td>{{ s['orderId'] ? ('ui.ad-order' | t) + ' ' + s['orderId'] : s['bookingId'] ? ('ui.ad-booking' | t) + ' ' + s['bookingId'] : ('ui.ad-rental' | t) + ' ' + s['rentalId'] }}</td>
              <td>{{ $any(s['legType']) | tr }}</td>
              <td>{{ nameOf(s['supplierCompanyId']) }}</td>
              <td>{{ nameOf(s['deliveryProviderCompanyId']) }}</td>
              <td>{{ $any(s['status']) | tr }}</td>
              <td>{{ $any(s['updatedAt'] || s['createdAt']) | date:'medium' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>{{ 'ui.trip-settlement' | t }}</h2>
      <p class="tool-empty" *ngIf="!settlements.length">{{ 'ui.ad-no-settlement' | t }}</p>
      <article class="card card-body" *ngFor="let p of settlements">
        <h3>{{ nameOf(p.providerId) }}</h3>
        <p>{{ 'ui.trip-ready-total' | t }} {{ p.statement.readyTotal | money }} · {{ 'ui.trip-held' | t }} {{ p.statement.heldCount }}</p>
        <ul>
          <li *ngFor="let l of p.statement.lines">{{ l.shipmentNumber }} · {{ l.fee === null ? '—' : (l.fee | money) }} · {{ ('ui.trip-line-' + l.status) | t }}<span *ngIf="l.reason"> · {{ l.reason | tr }}</span></li>
        </ul>
        <button type="button" class="btn btn-primary" (click)="settle(p.providerId)" [disabled]="busy || !p.statement.readyTotal">{{ 'ui.ad-record-settlement' | t }}</button>
      </article>
    </ng-container>
  `,
})
export class AdminDeliveryComponent implements OnInit {
  private readonly cycle = inject(DeliveryCycleService);
  private readonly companies = inject(CompanyService);
  private readonly trips = inject(DeliveryTripsService);
  settlements: { providerId: string; statement: SettlementStatement }[] = [];
  contracts: DeliveryContract[] = [];
  shipments: Record<string, unknown>[] = [];
  exceptions: Record<string, unknown>[] = [];
  stale: DeliveryContract[] = [];
  unused: DeliveryContract[] = [];
  report: DeliveryReport | null = null;
  names: Record<string, string> = {};
  notes: Record<string, string> = {};
  loading = false;
  busy = false;
  error = '';
  message = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const [{ contracts, shipments }, all] = await Promise.all([this.cycle.allForAdmin(), this.companies.listAll()]);
      this.contracts = contracts;
      this.shipments = [...shipments].sort((a, b) => String(b['updatedAt'] ?? b['createdAt'] ?? '').localeCompare(String(a['updatedAt'] ?? a['createdAt'] ?? '')));
      this.exceptions = openExceptions(shipments);
      this.report = deliveryReport(shipments);
      ({ stale: this.stale, unused: this.unused } = contractAttention(contracts, shipments));
      this.names = Object.fromEntries(all.map((c) => [String(c.id), c.name]));
      this.settlements = await this.trips.statementsForAdmin();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery records could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  nameOf(id: unknown): string {
    return this.names[String(id)] ?? `#${String(id ?? '')}`;
  }

  ex(s: Record<string, unknown>): Record<string, unknown> {
    return (s['exception'] as Record<string, unknown>) ?? {};
  }

  /** Mock settlement of the ready legs (DFD ED06/SP68): a record only, no money is moved. */
  async settle(providerId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await this.trips.recordSettlement(providerId);
      this.message = 'Mock settlement recorded. No money was moved.';
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The settlement could not be recorded.';
    } finally {
      this.busy = false;
    }
  }

  async resolve(s: Record<string, unknown>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await this.cycle.resolveException(String(s['id']), this.notes[String(s['id'])] ?? '');
      this.message = 'Exception marked as resolved.';
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The change was not saved.';
    } finally {
      this.busy = false;
    }
  }
}
