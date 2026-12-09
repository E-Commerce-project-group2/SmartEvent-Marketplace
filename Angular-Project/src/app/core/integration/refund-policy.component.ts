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
 * recorded. A deduction can be challenged through the existing disputes page; nothing is changed here.
 */
@Component({
  selector: 'app-my-deposits',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.deposit-title' | t" [description]="'ui.deposit-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="text-muted" *ngIf="!loading && !error && !rows.length">{{ 'ui.deposit-none' | t }}</p>
    <article class="card card-body" *ngFor="let row of rows">
      <h2>{{ row.rental.rentalNumber || row.rental.id }} · {{ row.rental.productSnapshot.name }}</h2>
      <p>{{ row.rental.period.startDate }} → {{ row.rental.period.endDate }} · {{ $any(row.rental.status) | tr }}</p>
      <p><strong>{{ 'ui.refund-deposit' | t }}</strong> {{ row.st.deposit | money }} · {{ ('ui.deposit-stage-' + row.st.stage) | t }}</p>
      <ul *ngIf="row.st.deducted || row.st.refunded || row.st.balanceDue">
        <li *ngIf="row.st.lateFee">{{ 'ui.deposit-late' | t }} {{ row.st.lateDays }} · {{ row.st.lateFee | money }}</li>
        <li *ngIf="row.st.damageCharge">{{ 'ui.deposit-damage' | t }} {{ row.st.damageCharge | money }}</li>
        <li>{{ 'ui.deposit-deducted' | t }} {{ row.st.deducted | money }}</li>
        <li>{{ 'ui.deposit-refunded-amount' | t }} {{ row.st.refunded | money }}</li>
        <li *ngIf="row.st.balanceDue">{{ 'ui.deposit-balance' | t }} {{ row.st.balanceDue | money }}</li>
      </ul>
      <p class="text-muted">{{ row.st.next | tr }}</p>
      <p *ngIf="row.rental.returnCheck?.notes"><strong>{{ 'ui.deposit-company-note' | t }}</strong> {{ row.rental.returnCheck?.notes }}</p>
      <a *ngIf="row.st.canDispute" routerLink="/account/disputes" class="btn btn-secondary">{{ 'ui.deposit-dispute' | t }}</a>
    </article>
    <section>
      <h2>{{ 'ui.refund-policy' | t }}</h2>
      <ul><li *ngFor="let p of policy">{{ p.text | tr }}</li></ul>
    </section>
  `,
})
export class MyDepositsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly rentals = inject(RentalService);

  readonly policy = REFUND_POLICY;
  loading = false;
  error = '';
  rows: { rental: RentalRecord; st: DepositStatement }[] = [];

  ngOnInit(): void {
    void this.load();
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
      this.rows = mine
        .map((rental) => ({ rental, st: depositStatement(rental) }))
        .filter((r) => r.st.stage !== 'none')
        .sort((a, b) => String(b.rental.period.startDate).localeCompare(String(a.rental.period.startDate)));
    } catch {
      this.error = 'Your deposits could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
