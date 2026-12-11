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
import type { EventModel } from '../../models/event.model';
import type { QuoteRequest, SupplierQuote } from '../../models/quote-request.model';
import { EventService } from '../../services/event.service';
import { QuoteRequestService } from '../../services/quote-request.service';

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
  draftItems: { name: string; quantity: number | null }[] = [{ name: '', quantity: 1 }];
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
  private listings: { companyId: string; name: string; category: string }[] = [];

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
      this.listings = [...publishedProducts, ...publishedServices].map(item => ({
        companyId: item.companyId, name: item.name, category: categoryNames.get(item.categoryId) ?? '',
      }));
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
    this.draftItems.push({ name: '', quantity: 1 });
  }

  removeItem(index: number): void {
    if (this.draftItems.length > 1) this.draftItems.splice(index, 1);
  }

  get matchedSuppliers(): CompanyRecord[] {
    const names = this.draftItems.map(item => item.name.trim().toLowerCase()).filter(Boolean);
    if (!names.length) return [];

    return this.suppliers.filter(company => this.listings.some(listing =>
      listing.companyId === company.id && names.some(name =>
        listing.name.trim().toLowerCase().includes(name) || listing.category.toLowerCase() === name),
    ));
  }
  get visibleSuppliers(): CompanyRecord[] {
    const query = this.supplierSearch.trim().toLowerCase();
    return this.suppliers.filter(supplier => supplier.name.toLowerCase().includes(query));
  }

  get supplierGroups() {
    return [
      { label: 'Equipment suppliers', suppliers: this.visibleSuppliers.filter(company => company.companyType === 'equipment_company') },
      { label: 'Service providers', suppliers: this.visibleSuppliers.filter(company => company.companyType === 'service_provider') },
    ].filter(group => group.suppliers.length);
  }

  get allSuppliersSelected(): boolean {
    return this.suppliers.length > 0 && this.selectedSupplierCount === this.suppliers.length;
  }

  selectAllSuppliers(selected: boolean): void {
    this.selectedSuppliers = selected ? Object.fromEntries(this.suppliers.map(supplier => [supplier.id, true])) : {};
  }

  supplierCategories(supplier: CompanyRecord): string {
    return [...new Set(this.listings.filter(listing => listing.companyId === supplier.id)
      .map(listing => listing.category).filter(Boolean))].join(', ');
  }

  get selectedSupplierCount(): number {
    return this.suppliers.filter(supplier => this.selectedSuppliers[supplier.id]).length;
  }

  supplierName(id: string): string {
    return this.suppliers.find(supplier => supplier.id === id)?.name ?? 'Supplier #' + id;
  }

  async sendRequest(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || event.userId !== user.id || this.saving) return;
    this.error = '';
    this.requestError = '';
    this.message = '';
    const items = this.draftItems.map(item => ({ name: item.name.trim(), quantity: item.quantity ?? 0 }));
    if (!items.length || items.some(item => !item.name || item.name.length > 120 ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1)) {
      this.requestError = 'Enter an item name and a positive whole quantity for every item.';
      return;
    }
    const supplierIds = this.suppliers.filter(supplier => this.selectedSuppliers[supplier.id]).map(supplier => supplier.id);
    const expiry = new Date(this.expiresAt);
    if (!supplierIds.length) {
      this.requestError = 'Select at least one supplier.';
      return;
    }
    if (!(expiry.getTime() > Date.now())) {
      this.requestError = 'Enter a future expiry for the quote request.';
      return;
    }

    this.saving = true;
    try {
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
        expiresAt: expiry.toISOString(),
        quotes: [],
      }));
      this.requests = [request, ...this.requests];
      this.draftItems = [{ name: '', quantity: 1 }];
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
      if (quote.deliveryFee) return 'This booking includes a separate delivery fee. Booking is unavailable until the fee can be carried into payment.';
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
