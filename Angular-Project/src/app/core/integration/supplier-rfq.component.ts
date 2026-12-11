import { Component, OnInit, inject } from '@angular/core';
import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';
import { SharedModule } from '../../shared/shared.module';
import { ProductService } from '../services/product.service';
import { ServiceCatalogService } from '../services/service-catalog.service';
import type { Product } from '../models/product.model';
import type { ServiceRecord } from '../models/service.model';
import { quoteFulfillmentProblem } from './quote-fulfillment';
import { canQuoteProblem, latestQuote, myQuotes, quoteDraftErrors, quoteTotal, supplierStatus, SupplierQuoteValidationError } from './supplier-rfq';
import type { LinkedEventBooking, QuoteDraft, SupplierRfqStatus } from './supplier-rfq';
import { SupplierRfqService } from './supplier-rfq.service';

interface UiLine {
  itemId: string;
  offeredQuantity: number | null;
  unitPrice: number | null;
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
  styleUrls: ['../../features/service-provider/provider-pages-theme.css', '../../features/service-provider/provider-headings-theme.css', './supplier-rfq.component.css'],
  templateUrl: './supplier-rfq.component.html',
})
export class SupplierRfqComponent implements OnInit {
  private readonly svc = inject(SupplierRfqService);
  private readonly productsApi = inject(ProductService);
  private readonly servicesApi = inject(ServiceCatalogService);
  products: Product[] = [];
  services: ServiceRecord[] = [];
  lines: UiLine[] = [];
  linkedEvent: LinkedEventBooking | null = null;
  eventError = '';
  eventLoading = false;
  deadlineLocal = '';
  private eventLoadId = 0;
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
    this.eventLoadId++;
    this.linkedEvent = null;
    this.eventError = '';
    this.eventLoading = false;
    const deadline = new Date(row.request.expiresAt);
    this.deadlineLocal = Number.isFinite(deadline.getTime())
      ? new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000).toISOString().slice(0, 19)
      : '';
    this.deliveryFee = last?.deliveryFee ?? null;
    this.deposit = last?.deposit ?? null;
    this.draft = {
      lines: [],
      terms: last?.terms ?? '',
      validUntil: this.deadlineLocal,
    };
    if (this.hasServiceSelection()) void this.loadLinkedEvent(row);
  }

  close(): void {
    this.eventLoadId++;
    this.openId = '';
  }

  clearErrors(...fields: string[]): void {
    for (const field of fields) delete this.errors[field];
  }

  changeKind(line: UiLine, row: Row): void {
    this.clearErrors('kind-' + line.itemId, 'listing-' + line.itemId, 'package-' + line.itemId, 'period-' + line.itemId);
    line.productId = '';
    line.serviceId = '';
    line.packageId = '';
    if (line.kind === 'service' && !this.linkedEvent && !this.eventLoading) void this.loadLinkedEvent(row);
  }

  async loadLinkedEvent(row: Row): Promise<void> {
    const loadId = ++this.eventLoadId;
    this.linkedEvent = null;
    this.eventError = '';
    this.eventLoading = true;
    delete this.errors['fulfillment'];
    delete this.errors['eventChanged'];
    try {
      const booking = await this.svc.linkedEvent(row.request);
      if (loadId === this.eventLoadId) this.linkedEvent = booking;
    } catch {
      if (loadId === this.eventLoadId) {
        this.eventError = String(row.request.eventId ?? '').trim()
          ? 'The linked event could not be loaded. Refresh its details before sending a service offer.'
          : 'No event is linked to this quote request. Ask the customer to link the event.';
      }
    } finally {
      if (loadId === this.eventLoadId) this.eventLoading = false;
    }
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

  hasServiceSelection(): boolean {
    return this.lines.some((line) => line.kind === 'service');
  }

  serviceBlocked(): boolean {
    const offersService = this.lines.some((line) => line.kind === 'service' && Number(line.offeredQuantity) > 0);
    return offersService && (this.eventLoading || !this.linkedEvent || this.linkedEvent.missing.length > 0 || !!this.errors['eventChanged']);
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

  async submit(row: Row): Promise<void> {
    if (this.saving || this.serviceBlocked()) return;
    const service = this.lines.find((line) => line.kind === 'service' && Number(line.offeredQuantity) > 0);
    const expiration = new Date(this.draft.validUntil);
    const draft: QuoteDraft = {
      lines: this.lines.map((l) => ({
        itemId: l.itemId, offeredQuantity: l.offeredQuantity ?? NaN, unitPrice: l.unitPrice ?? NaN, kind: l.kind,
        productId: l.productId, serviceId: l.serviceId, packageId: l.packageId || null,
        rentalPeriod: l.kind === 'rental' ? { startDate: l.rentStart, endDate: l.rentEnd } : null,
      })),
      ...(service && this.linkedEvent ? {
        fulfillment: {
          ...this.linkedEvent.details,
          serviceId: service.serviceId,
          packageId: service.packageId || null,
          notes: row.latest?.fulfillment?.notes,
        },
      } : {}),
      deliveryFee: this.deliveryFee === null || this.deliveryFee === undefined || String(this.deliveryFee) === '' ? undefined : Number(this.deliveryFee),
      deposit: this.hasRental() ? this.deposit ?? undefined : undefined,
      terms: this.draft.terms,
      validUntil: Number.isFinite(expiration.getTime()) ? expiration.toISOString() : '',
    };
    this.saveError = '';
    this.errors = quoteDraftErrors(row.request, draft);
    if (service?.serviceId) {
      const packages = this.packagesOf(service.serviceId);
      if (packages.length && !packages.some((entry) => entry.id === service.packageId)) {
        this.errors['package-' + service.itemId] = 'Choose one of the packages of that service.';
      }
    }
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    try {
      await this.svc.submitQuote(row.request.id, draft);
      this.close();
      await this.load();
    } catch (e) {
      if (e instanceof SupplierQuoteValidationError) this.errors = e.fields;
      else this.saveError = e instanceof Error ? e.message : 'The quote was not saved. Refresh and try again.';
    } finally {
      this.saving = false;
    }
  }
}
