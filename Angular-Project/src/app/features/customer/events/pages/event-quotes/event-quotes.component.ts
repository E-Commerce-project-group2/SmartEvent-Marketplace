import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { CategoryService } from '../../../../../core/services/category.service';
import { ProductService } from '../../../../../core/services/product.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { isValidEventDate } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import type { QuoteRequest, SupplierQuote } from '../../models/quote-request.model';
import { EventService } from '../../services/event.service';
import { QuoteRequestService } from '../../services/quote-request.service';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const GENERIC_ITEM_WORDS = new Set(['event', 'service', 'product', 'hour', 'hours', 'for', 'the', 'need', 'with']);
const JORDAN_OFFSET_MS = 3 * HOUR_MS;

type ItemType = 'product' | 'service';
type DraftItem = { type: ItemType | ''; name: string; quantity: number | null };
type CatalogListing = { type: ItemType; companyId: string; name: string; category: string };

const SUPPLIER_TYPE = {
  product: 'equipment_company',
  service: 'service_provider',
} as const;

@Component({
  selector: 'app-event-quotes',
  standalone: false,
  templateUrl: './event-quotes.component.html',
  styleUrls: ['./event-quotes.component.css', '../event-page-theme.css'],
})
export class EventQuotesComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly quoteService = inject(QuoteRequestService);
  private readonly companyService = inject(CompanyService);
  private readonly productService = inject(ProductService);
  private readonly serviceCatalog = inject(ServiceCatalogService);
  private readonly categoryService = inject(CategoryService);

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  event: EventModel | null = null;
  requests: QuoteRequest[] = [];
  suppliers: CompanyRecord[] = [];
  draftItems: DraftItem[] = [{ type: '', name: '', quantity: 1 }];
  selectedSuppliers: Record<string, boolean> = {};
  supplierSearch = '';
  requestError = '';
  responseError: { quoteId: string; message: string } | null = null;
  expiresAt = '';
  loading = false;
  saving = false;
  error = '';
  catalogError = '';
  message = '';
  revision: { quoteId: string; requestId: string; note: string } | null = null;
  acceptance: { quoteId: string; requestId: string } | null = null;
  private listings: CatalogListing[] = [];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (this.saving || this.loading || !this.eventId) return;
    this.loading = true;
    this.error = '';
    this.catalogError = '';
    this.event = null;

    try {
      const event = await firstValueFrom(this.events.getEvent(this.eventId));
      if (user?.role !== 'customer' || event.userId !== user.id || this.auth.user()?.id !== user.id) {
        this.error = 'Only the event owner can manage quote requests.';
        return;
      }

      this.requests = await firstValueFrom(this.quoteService.list(event.id, user.id));
      this.event = event;
      const [companies, products, services, categories] = await Promise.allSettled([
        this.companyService.listPublic(),
        this.productService.list(),
        this.serviceCatalog.listPublished(),
        this.categoryService.list(),
      ]);
      this.suppliers = companies.status === 'fulfilled' ? companies.value : [];
      const categoryNames = new Map((categories.status === 'fulfilled' ? categories.value : [])
        .map(category => [category.id, category.name]));
      const publishedProducts = products.status === 'fulfilled'
        ? products.value.filter(product => product.status === 'published') : [];
      const publishedServices = services.status === 'fulfilled' ? services.value : [];
      this.listings = [
        ...publishedProducts.map(item => ({
          type: 'product' as const, companyId: item.companyId, name: item.name, category: categoryNames.get(item.categoryId) ?? '',
        })),
        ...publishedServices.map(item => ({
          type: 'service' as const, companyId: item.companyId, name: item.name, category: categoryNames.get(item.categoryId) ?? '',
        })),
      ];
      this.updateSupplierSelection();
      if ([companies, products, services, categories].some(result => result.status === 'rejected')) {
        this.catalogError = 'Some supplier information could not be loaded. Refresh to try again.';
      }
    } catch {
      this.error = 'Could not load quote requests. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  addItem(): void {
    this.draftItems.push({ type: '', name: '', quantity: 1 });
  }

  removeItem(index: number): void {
    if (this.draftItems.length <= 1) return;
    this.draftItems.splice(index, 1);
    this.updateSupplierSelection();
  }

  get requestedTypes(): Set<ItemType> {
    return new Set(this.draftItems.map(item => item.type).filter(type => type === 'product' || type === 'service'));
  }

  get hasNamedItem(): boolean {
    return this.draftItems.some(item => item.type && item.name.trim());
  }

  get eligibleSuppliers(): CompanyRecord[] {
    const types = new Set([...this.requestedTypes].map(type => SUPPLIER_TYPE[type]));
    return this.suppliers.filter(supplier => types.has(supplier.companyType));
  }

  updateSupplierSelection(): void {
    const allowed = new Set(this.eligibleSuppliers.map(supplier => supplier.id));
    for (const id of Object.keys(this.selectedSuppliers)) {
      if (!allowed.has(id)) delete this.selectedSuppliers[id];
    }
  }

  get catalogMatches(): Map<string, string[]> {
    const terms = this.draftItems.map(item => ({ type: item.type, words: this.searchWords(item.name)
      .filter(word => !GENERIC_ITEM_WORDS.has(word)) }));
    const eligibleTypes = new Map(this.eligibleSuppliers.map(supplier => [supplier.id, supplier.companyType]));
    const matches = new Map<string, string[]>();
    for (const listing of this.listings) {
      if (eligibleTypes.get(listing.companyId) !== SUPPLIER_TYPE[listing.type]) continue;
      const words = this.searchWords(listing.name + ' ' + listing.category);
      if (terms.some(item => item.type === listing.type && item.words.length &&
          item.words.every(term => words.some(word => word.startsWith(term) || term === word + 's')))) {
        const names = matches.get(listing.companyId) ?? [];
        if (!names.includes(listing.name)) matches.set(listing.companyId, [...names, listing.name]);
      }
    }
    return matches;
  }

  private searchWords(value: string): string[] {
    return value.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  }

  visibleSuppliers(matches: Map<string, string[]>): CompanyRecord[] {
    const query = this.supplierSearch.trim().toLowerCase();
    const matchingCompanies = query ? new Set(this.listings.filter(listing =>
      listing.name.toLowerCase().includes(query) || listing.category.toLowerCase().includes(query),
    ).map(listing => SUPPLIER_TYPE[listing.type] + ':' + listing.companyId)) : null;
    return this.eligibleSuppliers.filter(supplier =>
      !query || supplier.name.toLowerCase().includes(query) || matchingCompanies?.has(supplier.companyType + ':' + supplier.id),
    ).sort((a, b) => Number(matches.has(b.id)) - Number(matches.has(a.id)) || a.name.localeCompare(b.name));
  }

  supplierGroups(suppliers: CompanyRecord[]) {
    return [
      { label: 'Equipment suppliers', suppliers: suppliers.filter(company => company.companyType === 'equipment_company') },
      { label: 'Service providers', suppliers: suppliers.filter(company => company.companyType === 'service_provider') },
    ].filter(group => group.suppliers.length);
  }

  readonly supplierSelected = (supplier: CompanyRecord): boolean => !!this.selectedSuppliers[supplier.id];

  selectSuppliers(suppliers: CompanyRecord[], selected: boolean): void {
    for (const supplier of suppliers) this.selectedSuppliers[supplier.id] = selected;
  }

  get selectedSupplierCount(): number {
    return this.eligibleSuppliers.filter(this.supplierSelected).length;
  }

  supplierName(id: string): string {
    return this.suppliers.find(supplier => supplier.id === id)?.name ?? 'Supplier #' + id;
  }

  get earliestExpiry(): string {
    const nextMinute = (Math.floor(Date.now() / MINUTE_MS) + 1) * MINUTE_MS;
    return new Date(nextMinute + JORDAN_OFFSET_MS).toISOString().slice(0, 16);
  }

  get latestExpiry(): string | null {
    const event = this.event;
    if (!event) return null;
    const start = this.eventStart(event);
    return Number.isFinite(start)
      ? new Date(start + JORDAN_OFFSET_MS - HOUR_MS).toISOString().slice(0, 16) : null;
  }

  get canSetExpiry(): boolean {
    const latest = this.latestExpiry;
    return latest !== null && latest >= this.earliestExpiry;
  }

  private eventStart(event: EventModel): number {
    return Date.parse(event.date + 'T' + event.startTime + ':00+03:00');
  }

  private expiryProblem(expiry: number, event: EventModel): string {
    const start = this.eventStart(event);
    if (!Number.isFinite(start) || start <= Date.now()) {
      return 'Quote requests must be sent before the event begins. Check the event date and time.';
    }
    if (!(expiry > Date.now())) return 'Enter a future expiry for the quote request.';
    if (expiry > start - HOUR_MS) return 'Request expiry must be at least one hour before the event starts.';
    return '';
  }

  async sendRequest(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || event.userId !== user.id || this.saving) return;
    this.error = '';
    this.requestError = '';
    this.message = '';
    if (this.draftItems.some(item => item.type !== 'product' && item.type !== 'service')) {
      this.requestError = 'Choose Product or Service for every item.';
      return;
    }
    const items = this.draftItems.map(item => ({ name: item.name.trim(), quantity: item.quantity ?? 0 }));
    if (!items.length || items.some(item => !item.name || item.name.length > 120 ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1)) {
      this.requestError = 'Enter an item name and a positive whole quantity for every item.';
      return;
    }
    const supplierIds = this.eligibleSuppliers.filter(this.supplierSelected).map(supplier => supplier.id);
    const [expiryDay] = this.expiresAt.split('T');
    const expiry = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(this.expiresAt) && isValidEventDate(expiryDay)
      ? Date.parse(this.expiresAt + ':00+03:00') : NaN;
    if (!supplierIds.length) {
      this.requestError = 'Select at least one supplier.';
      return;
    }
    this.requestError = this.expiryProblem(expiry, event);
    if (this.requestError) return;

    this.saving = true;
    try {
      const currentEvent = await firstValueFrom(this.events.getEvent(event.id));
      if (currentEvent.id !== event.id || currentEvent.userId !== user.id || this.auth.user()?.id !== user.id) {
        this.requestError = 'Could not verify the event owner. Refresh the page before sending.';
        return;
      }
      this.event = currentEvent;
      this.requestError = this.expiryProblem(expiry, currentEvent);
      if (this.requestError) return;
      const request = await firstValueFrom(this.quoteService.create({
        eventId: event.id,
        customerId: user.id,
        supplierIds,
        items: items.map(item => ({
          itemId: crypto.randomUUID(), name: item.name, quantity: item.quantity, unit: 'item', notes: null,
        })),
        status: 'open',
        acceptedQuoteId: null,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(expiry).toISOString(),
        quotes: [],
      }));
      this.requests = [request, ...this.requests];
      this.draftItems = [{ type: '', name: '', quantity: 1 }];
      this.selectedSuppliers = {};
      this.supplierSearch = '';
      this.expiresAt = '';
      this.message = 'Quote request saved.';
    } catch {
      this.requestError = 'Could not save the quote request. Refresh the list before trying again.';
    } finally {
      this.saving = false;
    }
  }

  quoteTotal(quote: SupplierQuote): number {
    return (quote.items ?? []).reduce((total, item) =>
      total + Math.round(item.unitPrice * item.offeredQuantity * 1000), Math.round((quote.deliveryFee ?? 0) * 1000)) / 1000;
  }

  canRespond(request: QuoteRequest, quote: SupplierQuote): boolean {
    return this.quoteService.canRespond(request, quote);
  }

  acceptProblem(quote: SupplierQuote): string {
    return this.quoteService.acceptProblem(quote);
  }

  continuationProblem(quote: SupplierQuote): string {
    const problem = this.acceptProblem(quote);
    if (problem) return problem;
    if (quote.items.every(item => item.kind === 'purchase')) return '';
    if (quote.items.length === 1 && quote.items[0].kind === 'rental') return '';
    if (quote.items.length === 1 && quote.items[0].kind === 'service') {
      if (this.quoteTotal(quote) <= 0) return 'Ask the supplier for an offer with a payable total.';
      return '';
    }
    return 'Mixed offers and multiple rental items require separate quotes before checkout.';
  }

  async respond(request: QuoteRequest, quote: SupplierQuote, note: string | null): Promise<void> {
    const user = this.auth.user();
    if (user?.role !== 'customer' || request.customerId !== user.id || this.saving) return;
    this.saving = true;
    this.error = '';
    this.responseError = null;
    this.message = '';
    try {
      const updated = await firstValueFrom(this.quoteService.respond(this.eventId, user.id, request.id, quote.id, note));
      this.requests = this.requests.map(item => item.id === updated.id ? updated : item);
      this.revision = null;
      this.acceptance = null;
      this.message = note === null ? 'Offer accepted.' : 'Revision request saved.';
    } catch (error) {
      this.responseError = {
        quoteId: quote.id,
        message: error instanceof Error && error.name !== 'HttpErrorResponse'
          ? error.message : 'Could not update the offer. Refresh the list before trying again.',
      };
    } finally {
      this.saving = false;
    }
  }
}
