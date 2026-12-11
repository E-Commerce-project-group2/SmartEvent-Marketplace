import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { BookingService } from '../services/booking.service';
import { SharedModule } from '../../shared/shared.module';
import { providerFinance } from './provider-finance';
import type { ProviderFinance } from './provider-finance';
import { DeliveryTripsService } from './delivery-trips.service';
import type { SettlementStatement } from './delivery-trips';

/**
 * Service provider financial report (DFD SP18): booked values from the provider's own bookings, plus (moved here
 * 2026-12-11, delivery providers only) the delivery settlement statement (SP68 / ED06) - the same unchanged
 * `DeliveryTripsService.myStatement()` the Schedule page used to show, just read-only on the Reports page now.
 */
@Component({
  selector: 'app-provider-finance',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.pf-title' | t" [description]="'ui.pf-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    <ng-container *ngIf="report">
      <dl class="stats">
        <dt>{{ 'ui.pf-completed' | t }}</dt><dd>{{ report.completedValue | money }}</dd>
        <dt>{{ 'ui.pf-confirmed' | t }}</dt><dd>{{ report.confirmedValue | money }}</dd>
        <dt>{{ 'ui.pf-pending' | t }}</dt><dd>{{ report.pendingValue | money }}</dd>
        <dt>{{ 'ui.pf-cancelled' | t }}</dt><dd>{{ report.cancelledCount }}</dd>
        <dt>{{ 'ui.pf-rejected' | t }}</dt><dd>{{ report.rejectedCount }}</dd>
      </dl>
      <table class="table" *ngIf="report.months.length">
        <thead><tr><th>{{ 'ui.pf-month' | t }}</th><th>{{ 'ui.pf-count' | t }}</th><th>{{ 'ui.pf-confirmed' | t }}</th><th>{{ 'ui.pf-completed' | t }}</th></tr></thead>
        <tbody><tr *ngFor="let m of report.months"><td>{{ m.month }}</td><td>{{ m.count }}</td><td>{{ m.confirmed | money }}</td><td>{{ m.completed | money }}</td></tr></tbody>
      </table>
      <p class="text-muted">{{ 'ui.pf-note' | t }}</p>
    </ng-container>

    <ng-container *ngIf="statement">
      <h2>{{ 'ui.trip-settlement' | t }}</h2>
      <p>{{ 'ui.trip-ready-total' | t }} {{ statement.readyTotal | money }} · {{ 'ui.trip-held' | t }} {{ statement.heldCount }}</p>
      <table class="table" *ngIf="statement.lines.length">
        <thead><tr><th>{{ 'ui.trip-shipment' | t }}</th><th>{{ 'ui.trip-fee' | t }}</th><th>{{ 'ui.trip-payer' | t }}</th><th>{{ 'ui.trip-line-status' | t }}</th></tr></thead>
        <tbody>
          <tr *ngFor="let l of statement.lines">
            <td>{{ l.shipmentNumber }}</td><td>{{ l.fee === null ? '—' : (l.fee | money) }}</td><td>{{ l.payer ? (('del.payer.' + l.payer) | t) : '—' }}</td>
            <td>{{ ('ui.trip-line-' + l.status) | t }}<span *ngIf="l.reason"> · {{ l.reason | tr }}</span></td>
          </tr>
        </tbody>
      </table>
      <p class="text-muted">{{ 'ui.trip-limits' | t }}</p>
    </ng-container>
  `,
})
export class ProviderFinanceComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly bookings = inject(BookingService);
  private readonly trips = inject(DeliveryTripsService);
  report: ProviderFinance | null = null;
  /** Only set for an approved Delivery-category provider; stays null (and hidden) for every other provider type. */
  statement: SettlementStatement | null = null;
  loading = false;
  error = '';

  async ngOnInit(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.error = 'Your provider account is not linked to a company profile yet.'; return; }
    this.loading = true;
    try {
      this.report = providerFinance(await this.bookings.listByCompany(String(companyId)));
    } catch {
      this.error = 'Bookings could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
    this.statement = await this.trips.myStatement().catch(() => null);
  }
}
