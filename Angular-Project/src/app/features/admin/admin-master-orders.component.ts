import { Component, inject } from '@angular/core';
import { reconcileMaster } from '../../core/integration/master-order-reconcile';
import type { Reconciliation } from '../../core/integration/master-order-reconcile';
import { compareNewest } from './admin-records';
import { SharedModule } from '../../shared/shared.module';
import { MasterOrderService } from '../customer/cart/master-order.service';
import type { MasterOrderRecord } from '../customer/cart/master-order.service';
import type { AdminOperationRow } from './admin-operations.component';
import { AdminTransactionsService } from './admin-transactions.service';
import { BookingService } from '../../core/services/booking.service';

/** Administrator: one checkout by its checkoutId, its child orders and rentals, and whether the amounts reconcile. */
@Component({
  selector: 'app-admin-master-orders',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'dash.masterOrders' | t"></app-page-header>
    <form class="tool-form" (ngSubmit)="find()">
      <label>{{ 'ui.checkout-id' | t }}
        <input class="form-control" name="checkoutId" [(ngModel)]="checkoutId" dir="auto" required maxlength="80">
      </label>
      <button class="btn btn-primary" type="submit" [disabled]="loading">{{ 'ui.find' | t }}</button>
    </form>
    <p *ngIf="loading" role="status">{{ 'ui.reading-the-master-order-and-its-transactions' | t }}</p>
    <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    <p class="tool-empty" *ngIf="searched && !loading && !error && !master" role="status">{{ 'ui.no-master-order-has-this-checkout-id' | t }}</p>
    <ng-container *ngIf="searched && !loading && !error && !master && children.length">
      <!-- R-06: transactions with this checkoutId but no master order are legacy standalone checkouts, not a reconciliation failure -->
      <p class="notice" role="status">{{ 'ui.legacy-standalone-transactions' | t }}</p>
      <div class="records">
        <article class="record" *ngFor="let c of children">
          <header class="record-heading"><h3>{{ c.label | tr }} ({{ c.kind | tr }})</h3><span class="record-status" [attr.data-status]="c.status">{{ c.status | tr }}</span></header>
          <p class="record-meta">{{ c.company }} {{ 'ui.payment' | t }} {{ c.paymentStatus || ('not recorded' | tr) }} · {{ c.total === undefined ? 'no JOD total' : (c.total | money) }}</p>
        </article>
      </div>
    </ng-container>
    <ng-container *ngIf="master as m">
      <article class="record">
        <header class="record-heading"><h2>{{ m.orderNumber }}</h2><span class="record-status" [attr.data-status]="m.status">{{ m.status | tr }}</span></header>
        <dl class="record-facts">
          <div><dt>{{ 'ui.customer-2' | t }}</dt><dd><bdi>{{ m.customerId }}</bdi></dd></div>
          <div><dt>{{ 'ui.checkout-id' | t }}</dt><dd><bdi>{{ m.checkoutId }}</bdi></dd></div>
        </dl>
        <dl class="tool-stats" *ngIf="m.totals as t">
          <div><dt>{{ 'ui.subtotal' | t }}</dt><dd>{{ t.subtotal | money }}</dd></div>
          <div><dt>{{ 'ui.delivery-fees' | t }}</dt><dd>{{ t.deliveryFees | money }}</dd></div>
          <div><dt>{{ 'ui.deposit' | t }}</dt><dd>{{ t.deposit | money }}</dd></div>
          <div><dt>{{ 'ui.total-charged' | t }}</dt><dd>{{ t.total | money }}</dd></div>
        </dl>
        <p *ngIf="!m.totals" class="notice">{{ 'ui.this-master-order-has-no-totals' | t }}</p>
      </article>
      <p *ngIf="check" class="reconciliation-result" [attr.data-state]="check.state" role="status">
        <ng-container [ngSwitch]="check.state">
          <span *ngSwitchCase="'match'">{{ 'ui.reconciled-the-paid-child-transactions-add-up' | t }} {{ $any(check).children | money }} {{ 'ui.total-plus-deposit-unpaid-service-requests' | t }} {{ $any(check).requests }}.</span>
          <span *ngSwitchCase="'mismatch'">{{ 'ui.does-not-reconcile-children' | t }} {{ $any(check).children | money }}{{ 'ui.expected' | t }} {{ $any(check).expected | money }}.</span>
          <span *ngSwitchDefault>{{ 'ui.cannot-reconcile' | t }} {{ $any(check).reason }}</span>
        </ng-container>
      </p>
      <div class="records">
        <article class="record" *ngFor="let c of children">
          <header class="record-heading"><h3>{{ c.label | tr }} ({{ c.kind | tr }})</h3><span class="record-status" [attr.data-status]="c.status">{{ c.status | tr }}</span></header>
          <p class="record-meta">{{ c.company }} {{ 'ui.payment' | t }} {{ c.paymentStatus || ('not recorded' | tr) }} · {{ c.total === undefined ? 'no JOD total' : (c.total | money) }}</p>
        </article>
      </div>
      <p class="text-muted">{{ 'ui.service-bookings-sent-with-the-checkout-are' | t }}</p>
    </ng-container>
  `,
  styleUrls: ['./admin-page.css'],
})
export class AdminMasterOrdersComponent {
  private readonly masters = inject(MasterOrderService);
  private readonly transactions = inject(AdminTransactionsService);
  private readonly bookings = inject(BookingService);
  checkoutId = '';
  master: MasterOrderRecord | null = null;
  children: AdminOperationRow[] = [];
  check: Reconciliation | null = null;
  loading = false;
  searched = false;
  error = '';

  async find(): Promise<void> {
    const id = this.checkoutId.trim();
    if (!id || this.loading) return;
    this.loading = true;
    this.error = '';
    this.master = null;
    this.children = [];
    this.check = null;
    try {
      const [master, rows, bookings] = await Promise.all([this.masters.getByCheckoutIdForAdmin(id), this.transactions.list(), this.bookings.list()]);
      this.master = master;
      this.children = [
        ...rows.filter((r) => r.checkoutId === id),
        ...bookings.filter((b) => b.checkoutId === id).map((b) => ({
          id: b.id, checkoutId: id, eventId: b.eventId ?? undefined, label: b.bookingNumber || b.id, kind: 'booking', status: b.status,
          company: b.companyId, customer: b.customerId, date: b.createdAt, createdAt: b.createdAt,
          // A paid booking counts with the amount actually paid (service + customer delivery charge, decision 10).
          total: b.payment?.currency === 'JOD' ? b.payment.amount : b.pricing?.currency === 'JOD' ? b.pricing.total : undefined,
          paymentStatus: b.payment || b.paymentId ? 'paid' : 'request, not paid',
        } as AdminOperationRow)),
      ].sort((a, b) => compareNewest(a.createdAt, b.createdAt));
      if (master) this.check = reconcileMaster(master.totals, this.children);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The master order could not be read.';
    } finally {
      this.loading = false;
      this.searched = true;
    }
  }
}
