import { TranslatePipe, TranslateTextPipe } from '../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InjectionToken } from '@angular/core';
import { AdminRecords } from './admin-records';
import { AdminTransactionsService } from './admin-transactions.service';
import { AdminMarketplaceService } from './admin-marketplace.service';
import { AdminAiReviewComponent } from './admin-ai-review.component';
import { DashboardIconComponent } from '../../members/sara/reports/dashboard-icon.component';
import type { AdminReviewSource } from './admin-ai-review.component';

export type AdminOperationsView = 'catalog' | 'transactions' | 'bookings';

/** Display fields mapped by the service that owns the resource. */
export interface AdminOperationRow {
  id: string;
  reference?: string;
  checkoutId?: string;
  eventId?: string | null;
  label: string;
  kind: string;
  status: string;
  company: string;
  customer?: string;
  createdAt?: string;
  date?: string;
  time?: string;
  endDate?: string;
  deliveryDate?: string;
  returnDate?: string;
  quantity?: number;
  quantityLabel?: string;
  total?: number;
  amountLabel?: string;
  paymentStatus?: string;
  /** Price change recorded after checkout (rental date changes); used by the master-order reconciliation. */
  checkoutChange?: number;
  location?: string;
  notes?: string;
}

export const ADMIN_SERVICE_CATALOG = new InjectionToken<{
  list(): Promise<AdminOperationRow[]>;
  setStatus(id: string, status: 'suspended' | 'published'): Promise<AdminOperationRow>;
}>('Admin service catalog', {
  providedIn: 'root',
  factory: () => {
    const service = inject(AdminMarketplaceService);
    return { list: () => service.listServices(), setStatus: (id, status) => service.setServiceStatus(id, status) };
  },
});

export const ADMIN_TRANSACTIONS = new InjectionToken<{
  list(): Promise<AdminOperationRow[]>;
}>('Admin order and rental monitoring', { providedIn: 'root', factory: () => inject(AdminTransactionsService) });

export const ADMIN_BOOKINGS = new InjectionToken<{
  list(): Promise<AdminOperationRow[]>;
}>('Admin booking monitoring', {
  providedIn: 'root',
  factory: () => {
    const service = inject(AdminMarketplaceService);
    return { list: () => service.listBookings() };
  },
});

@Component({
  selector: 'app-admin-operations',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, FormsModule, AdminAiReviewComponent, DashboardIconComponent],
  templateUrl: './admin-operations.component.html',
  styleUrls: ['./admin-page.css', './admin-record-details.css'],
})
export class AdminOperationsComponent {
  @Input({ required: true }) view!: AdminOperationsView;
  private readonly catalog = inject(ADMIN_SERVICE_CATALOG, { optional: true });
  private readonly transactions = inject(ADMIN_TRANSACTIONS, { optional: true });
  private readonly bookings = inject(ADMIN_BOOKINGS, { optional: true });
  readonly records = new AdminRecords<AdminOperationRow>();
  query = '';
  checkout = '';
  kind = '';
  status = '';
  from = '';
  to = '';

  ngOnInit(): void { void this.load(); }

  private get source() {
    if (this.view === 'catalog') return this.catalog;
    if (this.view === 'bookings') return this.bookings;
    return this.transactions;
  }

  get connected(): boolean { return this.source !== null; }
  get statuses(): string[] { return [...new Set(this.records.rows.map((row) => row.status))].sort(); }
  get kinds(): string[] { return [...new Set(this.records.rows.map((row) => row.kind))].sort(); }
  get invalidDates(): boolean { return !!this.from && !!this.to && this.from > this.to; }

  load(): Promise<void> | undefined {
    const source = this.source;
    if (source) return this.records.load(() => source.list());
    return undefined;
  }

  get visible(): AdminOperationRow[] {
    if (this.invalidDates) return [];
    const text = this.query.trim().toLowerCase();
    const checkoutId = this.checkout.trim();
    return this.records.rows.filter((row) => (!this.status || row.status === this.status) &&
      (!this.kind || row.kind === this.kind) &&
      (this.view !== 'transactions' || !checkoutId || row.checkoutId === checkoutId) &&
      this.includesDate(row) &&
      `${row.label} ${row.reference ?? ''} ${row.id} ${row.eventId ?? ''} ${row.company} ${row.customer ?? ''}`.toLowerCase().includes(text));
  }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((row) => ({ label: row.label, ref: `${row.kind} ${row.id}`, facts: this.aiFacts(row) }));
  }

  aiFacts(row: AdminOperationRow): AdminReviewSource['facts'] {
    return {
      kind: row.kind, title: this.view === 'catalog' ? row.label : undefined,
      status: row.status, checkoutId: row.checkoutId, eventId: row.eventId, date: row.date, time: row.time, endDate: row.endDate,
      deliveryDate: row.deliveryDate, returnDate: row.returnDate, quantity: row.quantity,
      totalJod: row.total, paymentStatus: row.paymentStatus,
    };
  }

  private includesDate(row: AdminOperationRow): boolean {
    if (this.view === 'catalog' || (!this.from && !this.to)) return true;
    const day = row.date?.slice(0, 10);
    return !!day && (!this.from || day >= this.from) && (!this.to || day <= this.to);
  }

  change(row: AdminOperationRow): void {
    const source = this.catalog;
    if (this.view !== 'catalog' || !source || !['published', 'suspended'].includes(row.status)) return;
    void this.records.save(() => source.setStatus(row.id, row.status === 'suspended' ? 'published' : 'suspended'));
  }
}
