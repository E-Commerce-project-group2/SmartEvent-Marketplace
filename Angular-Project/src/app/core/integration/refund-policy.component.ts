import { newestRequests } from '../../features/customer/cart/newest-requests';
import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { ProductService } from '../services/product.service';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import type { Product } from '../models/product.model';
import { REFUND_POLICY, depositStatement, productRefundTerms, refundLedger, refundTotals } from './refund-policy';
import type { DepositStatement, RefundRow } from './refund-policy';

/**
 * /dashboard/company/refunds (O39): the cancellation and refund rules the platform applies, the deposit and late-fee terms of each of
 * the company's rental products, and every mock refund written on its orders and rentals. Read only: refunds happen only through the
 * existing cancel, reject and return actions.
 */
@Component({
  selector: 'app-company-refunds',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.refund-title' | t" [description]="'ui.refund-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>

    <section>
      <h2>{{ 'ui.refund-policy' | t }}</h2>
      <ul><li *ngFor="let p of policy">{{ p.text | tr }}</li></ul>
    </section>

    <section *ngIf="!loading && !error">
      <h2>{{ 'ui.refund-product-terms' | t }}</h2>
      <p class="text-muted" *ngIf="!terms.length">{{ 'ui.eqcal-no-products' | t }}</p>
      <table class="table" *ngIf="terms.length">
        <thead><tr><th scope="col">{{ 'ui.eqcal-product' | t }}</th><th scope="col">{{ 'ui.refund-deposit' | t }}</th><th scope="col">{{ 'ui.refund-late-fee' | t }}</th><th scope="col">{{ 'ui.refund-early' | t }}</th></tr></thead>
        <tbody>
          <tr *ngFor="let row of terms">
            <td>{{ row.product | localName }}</td>
            <td>{{ row.terms.deposit | money }}</td>
            <td>{{ row.terms.lateFeePerDay ? (row.terms.lateFeePerDay | money) : ('ui.refund-no-late-fee' | t) }}</td>
            <td>{{ ('ui.refund-early-' + row.terms.earlyReturnStored) | t }}<span class="text-muted" *ngIf="row.terms.earlyReturnStored !== row.terms.earlyReturnApplied"> · {{ 'ui.refund-early-pending' | t }}</span></td>
          </tr>
        </tbody>
      </table>

      <h2>{{ 'ui.refund-ledger' | t }}</h2>
      <p>{{ 'ui.refund-total-orders' | t }} {{ totals.orders | money }} · {{ 'ui.refund-total-rentals' | t }} {{ totals.rentals | money }} · {{ totals.count }}</p>
      <p class="text-muted" *ngIf="!ledger.length">{{ 'ui.refund-none' | t }}</p>
      <table class="table" *ngIf="ledger.length">
        <thead><tr><th scope="col">{{ 'ui.eqcal-date' | t }}</th><th scope="col">{{ 'ui.transaction' | t }}</th><th scope="col">{{ 'ui.refund-amount' | t }}</th><th scope="col">{{ 'ui.reason' | t }}</th></tr></thead>
        <tbody>
          <tr *ngFor="let r of ledger">
            <td>{{ r.at.slice(0, 10) }}</td>
            <td>{{ ('ui.refund-kind-' + r.kind) | t }} {{ r.label }}</td>
            <td>{{ r.amount | money }}</td>
            <td>{{ r.reason | tr }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  `,
})
export class CompanyRefundsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly products = inject(ProductService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  readonly policy = REFUND_POLICY;
  loading = false;
  error = '';
  terms: { product: Product; terms: NonNullable<ReturnType<typeof productRefundTerms>> }[] = [];
  ledger: RefundRow[] = [];
  totals = { orders: 0, rentals: 0, count: 0 };

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user || user.role !== 'company' || !user.companyId) {
      this.error = 'Sign in as an equipment company to see refunds.';
      return;
    }
    this.loading = true;
    try {
      const companyId = String(user.companyId);
      const [products, orders, rentals] = await Promise.all([this.products.listByCompany(companyId), this.orders.getByCompany(companyId), this.rentals.getByCompany(companyId)]);
      this.terms = products
        .filter((p) => String(p.companyId) === companyId && p.offerType !== 'sale' && p.rental)
        .map((product) => ({ product, terms: productRefundTerms(product.rental)! }));
      this.ledger = refundLedger([
        ...orders.map((o) => ({ kind: 'order' as const, id: o.id, label: o.orderNumber || o.id, status: o.status, payment: o.payment })),
        ...rentals.map((r) => ({ kind: 'rental' as const, id: r.id, label: r.rentalNumber || r.id, status: r.status, payment: r.payment })),
      ]);
      this.totals = refundTotals(this.ledger);
    } catch {
      this.error = 'Refunds could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}

/**
 * /account/deposits (C40): the customer's own rentals with what happened to each deposit, from the return inspection the company
 * recorded. Questions about a deduction go to the company; nothing is changed here.
 */
@Component({
  selector: 'app-my-deposits',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="page-container deposits-page">
      <app-page-header [title]="'ui.deposit-title' | t" [description]="'ui.deposit-subtitle' | t"></app-page-header>
      <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
      <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
      <p class="text-muted" *ngIf="!loading && !error && !rows.length">{{ 'ui.deposit-none' | t }}</p>

      <!-- Search box + deposit stage filter, the same look as My Orders and My Rentals -->
      <ng-container *ngIf="rows.length">
        <div class="filter-bar deposits-filters">
          <label class="filter-field filter-search">
            <span class="form-label">{{ 'Search deposits' | tr }}</span>
            <input type="search" class="form-control" [(ngModel)]="searchText"
              [placeholder]="'Rental number or equipment name' | tr">
          </label>

          <label class="filter-field">
            <span class="form-label">{{ 'ui.filter-by-status' | t }}</span>
            <select class="form-select" [(ngModel)]="selectedStage">
              <option value="">{{ 'ui.all-statuses' | t }}</option>
              <option *ngFor="let stage of stages" [value]="stage">{{ ('ui.deposit-stage-' + stage) | t }}</option>
            </select>
          </label>

          <button *ngIf="hasFilters" type="button" class="btn btn-secondary" (click)="clearFilters()">{{ 'ui.clear-filters' | t }}</button>
        </div>

        <p class="deposits-count" role="status">{{ 'ui.showing' | t }} {{ visibleRows.length }} / {{ rows.length }}</p>
        <p *ngIf="!visibleRows.length" class="text-muted">{{ 'No deposits match your search. Try a different search or status.' | tr }}</p>
      </ng-container>

      <div *ngIf="visibleRows.length" class="table-container" role="region" [attr.aria-label]="'ui.deposit-title' | t" tabindex="0">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ 'ui.rental-number' | t }}</th>
              <th scope="col">{{ 'ui.status' | t }}</th>
              <th scope="col">{{ 'ui.refund-deposit' | t }}</th>
              <th scope="col">{{ 'Taken from deposit' | tr }}</th>
              <th scope="col">{{ 'Refunded' | tr }}</th>
              <th scope="col">{{ 'ui.actions' | t }}</th>
            </tr>
          </thead>
          <tbody>
            <ng-container *ngFor="let row of visibleRows">
              <tr>
                <th scope="row">
                  <a [routerLink]="['/rentals/order', row.rental.id]">{{ row.rental.rentalNumber || row.rental.id }}</a>
                  <span class="equipment-name">{{ row.rental.productSnapshot.name }}</span>
                </th>
                <td><span class="badge deposit-status" [attr.data-stage]="row.st.stage">{{ ('ui.deposit-stage-' + row.st.stage) | t }}</span></td>
                <td class="deposit-money">{{ row.st.deposit | money }}</td>
                <td class="deposit-money">{{ row.st.deducted | money }}</td>
                <td class="deposit-money refunded-amount">{{ row.st.refunded | money }}</td>
                <td><button type="button" class="btn btn-link" [attr.aria-expanded]="expandedId === row.rental.id"
                  (click)="expandedId = expandedId === row.rental.id ? '' : row.rental.id">
                  {{ (expandedId === row.rental.id ? 'Hide details' : 'Show details') | tr }}
                </button></td>
              </tr>
              <tr *ngIf="expandedId === row.rental.id" class="inspection-row">
                <td colspan="6">
                  <p>{{ row.rental.period.startDate | date:'mediumDate' }} &ndash; {{ row.rental.period.endDate | date:'mediumDate' }}</p>
                  <p>{{ row.st.next | tr }}</p>
                  <dl *ngIf="row.st.lateFee || row.st.damageCharge || row.st.balanceDue || row.rental.returnCheck?.notes">
                    <ng-container *ngIf="row.st.lateFee">
                      <dt>{{ 'ui.deposit-late' | t }}</dt><dd>{{ row.st.lateDays }} &middot; {{ row.st.lateFee | money }}</dd>
                    </ng-container>
                    <ng-container *ngIf="row.st.damageCharge">
                      <dt>{{ 'ui.deposit-damage' | t }}</dt><dd>{{ row.st.damageCharge | money }}</dd>
                    </ng-container>
                    <ng-container *ngIf="row.st.balanceDue">
                      <dt>{{ 'ui.deposit-balance' | t }}</dt><dd>{{ row.st.balanceDue | money }}</dd>
                    </ng-container>
                    <ng-container *ngIf="row.rental.returnCheck?.notes as note">
                      <dt>{{ 'ui.deposit-company-note' | t }}</dt><dd>{{ note }}</dd>
                    </ng-container>
                  </dl>
                </td>
              </tr>
            </ng-container>
          </tbody>
        </table>
      </div>

      <details class="card card-body deposit-policy">
        <summary>{{ 'ui.refund-policy' | t }}</summary>
        <ul><li *ngFor="let p of policy">{{ p.text | tr }}</li></ul>
      </details>
    </section>
  `,
  styles: [`
    .equipment-name { display: block; margin-block-start: .25rem; color: var(--text-muted); font-weight: 400; }
    .deposit-money { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .refunded-amount { font-weight: 700; }
    .deposit-status { white-space: nowrap; }
    .deposit-status[data-stage='held'], .deposit-status[data-stage='partly_refunded'] {
      background: var(--warning-bg); color: var(--warning);
    }
    .deposit-status[data-stage='refunded'] { background: var(--success-bg); color: var(--success); }
    .deposit-status[data-stage='kept'] { background: var(--danger-bg); color: var(--danger); }
    .inspection-row td { background: var(--info-bg); }
    .inspection-row p { margin: 0 0 .5rem; }
    .inspection-row dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: .35rem 1rem; margin: 0; }
    .inspection-row dt { font-weight: 600; }
    .inspection-row dd { margin: 0; overflow-wrap: anywhere; }
    /* the search and the stage filter sit together in one light panel */
    .deposits-filters {
      align-items: flex-end;
      padding: var(--space-4);
      background: color-mix(in srgb, var(--background) 42%, var(--surface));
      border: 1px solid var(--border-color);
      border-radius: var(--radius-card);
    }
    .filter-field { display: grid; gap: var(--space-1); flex: 1 1 12rem; min-width: 0; }
    .filter-search { flex: 2 1 16rem; }
    .deposits-filters .form-control, .deposits-filters .form-select { width: 100%; }
    .deposits-filters .form-label { margin: 0; }
    .deposits-count { margin: 0 0 var(--space-3); color: var(--text-muted); font-size: var(--label-size); }
    .deposit-policy { margin-block-start: 1rem; }
    .deposit-policy summary { cursor: pointer; font-weight: 600; }
    .deposit-policy li + li { margin-block-start: .4rem; }
  `],
})
export class MyDepositsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly rentals = inject(RentalService);

  readonly policy = REFUND_POLICY;
  loading = false;
  error = '';
  expandedId = '';
  rows: { rental: RentalRecord; st: DepositStatement }[] = [];
  /** The deposit stages found in the rows, for the filter list. */
  stages: string[] = [];
  selectedStage = '';
  /** Text typed in the search box (rental number or equipment name). */
  searchText = '';

  ngOnInit(): void {
    void this.load();
  }

  /** The rows that match the chosen stage AND the search text. */
  get visibleRows(): { rental: RentalRecord; st: DepositStatement }[] {
    const search = this.searchText.trim().toLowerCase();

    return this.rows.filter(row => {
      // 1. the stage filter
      if (this.selectedStage && row.st.stage !== this.selectedStage) return false;

      // 2. the search: look in the rental number and in the equipment name
      if (!search) return true;
      const text = ((row.rental.rentalNumber || row.rental.id) + ' ' + row.rental.productSnapshot.name).toLowerCase();
      return text.includes(search);
    });
  }

  /** True when the search box or the stage filter is in use. */
  get hasFilters(): boolean {
    return this.searchText.trim() !== '' || this.selectedStage !== '';
  }

  clearFilters(): void {
    this.searchText = '';
    this.selectedStage = '';
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user) {
      this.error = 'Sign in to see your deposits.';
      return;
    }
    this.loading = true;
    try {
      const mine = await this.rentals.getByCustomer(String(user.id));
      this.rows = newestRequests(mine)
        .map((rental) => ({ rental, st: depositStatement(rental) }))
        .filter((r) => r.st.stage !== 'none');
      this.stages = [...new Set(this.rows.map(row => row.st.stage))].sort();
    } catch {
      this.error = 'Your deposits could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
