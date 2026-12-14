import { Component, Input, inject } from '@angular/core';
import { InjectionToken } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AdminRecords } from './admin-records';
import { AdminTransactionsService } from './admin-transactions.service';
import type { AdminShipmentSource, AdminShipmentTracking } from './admin-transactions.service';
import type { TrackingStep } from '../../core/services/tracking-steps';
import { ADMIN_BOOKING_STATUSES, AdminMarketplaceService } from './admin-marketplace.service';
import { AdminAiReviewComponent } from './admin-ai-review.component';
import { DashboardIconComponent } from '../../members/sara/reports/dashboard-icon.component';
import { DELIVERY_CATEGORY_SLUG, SERVICE_CATEGORY_SLUGS } from '../../core/auth/authorization.models';
import type { ServiceCategorySlug } from '../../core/auth/authorization.models';
import { categoryLabel } from '../../core/data/company-directory';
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
  categorySlug?: ServiceCategorySlug;
  status: string;
  companyId?: string;
  bookingSteps?: TrackingStep[];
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
  tracking(kind: AdminShipmentSource, id: string, companyId: string): Promise<AdminShipmentTracking[]>;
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
  imports: [SharedModule, AdminAiReviewComponent, DashboardIconComponent],
  templateUrl: './admin-operations.component.html',
  styleUrls: ['./admin-page.css', './admin-record-details.css'],
})
export class AdminOperationsComponent {
  @Input({ required: true }) view!: AdminOperationsView;
  private readonly catalog = inject(ADMIN_SERVICE_CATALOG, { optional: true });
  private readonly transactions = inject(ADMIN_TRANSACTIONS, { optional: true });
  private readonly bookings = inject(ADMIN_BOOKINGS, { optional: true });
  readonly records = new AdminRecords<AdminOperationRow>();
  readonly serviceCategories = SERVICE_CATEGORY_SLUGS.filter((slug) => slug !== DELIVERY_CATEGORY_SLUG);
  readonly categoryLabel = categoryLabel;
  query = '';
  checkout = '';
  kind = '';
  status = '';
  from = '';
  to = '';
  selectedDetails: AdminOperationRow | null = null;
  trackingRows: AdminShipmentTracking[] = [];
  loadingTracking = false;
  trackingError = false;
  private trackingRequest = 0;

  ngOnInit(): void { void this.load(); }

  private get source() {
    if (this.view === 'catalog') return this.catalog;
    if (this.view === 'bookings') return this.bookings;
    return this.transactions;
  }

  get connected(): boolean { return this.source !== null; }
  get statuses(): readonly string[] {
    if (this.view === 'bookings') return ADMIN_BOOKING_STATUSES;
    return [...new Set(this.records.rows.map((row) => row.status))].sort();
  }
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
      (!this.kind || (this.view === 'catalog' ? row.categorySlug : row.kind) === this.kind) &&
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

  async openDetails(row: AdminOperationRow): Promise<void> {
    this.selectedDetails = row;
    const request = ++this.trackingRequest;
    this.trackingRows = [];
    this.trackingError = false;
    this.loadingTracking = false;
    const kind = this.view === 'bookings' ? 'booking' : row.kind;
    if (this.view === 'catalog' || (kind !== 'order' && kind !== 'rental' && kind !== 'booking') || !row.companyId || !this.transactions) return;

    this.loadingTracking = true;
    try {
      const rows = await this.transactions.tracking(kind, row.id, row.companyId);
      if (request === this.trackingRequest) this.trackingRows = rows;
    } catch {
      if (request === this.trackingRequest) this.trackingError = true;
    } finally {
      if (request === this.trackingRequest) this.loadingTracking = false;
    }
  }

  closeDetails(): void {
    this.selectedDetails = null;
    this.trackingRequest++;
  }

  change(row: AdminOperationRow): void {
    const source = this.catalog;
    if (this.view !== 'catalog' || !source || !['published', 'suspended'].includes(row.status)) return;
    void this.records.save(() => source.setStatus(row.id, row.status === 'suspended' ? 'published' : 'suspended'));
  }
}
