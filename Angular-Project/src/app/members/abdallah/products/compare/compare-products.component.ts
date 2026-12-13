import { catalogPhoto } from '../catalog-photo';
import { rentUnits, saleUnits, stockSummary } from '../../../../core/services/offer-stock';
import { Component, DestroyRef, HostListener, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { CartService } from '../../../../core/services/cart.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import type { Product } from '../../../../core/models/product.model';
import type { CartLine } from '../../../../core/models/cart.model';
import { unitCargo } from '../../../../core/services/cargo';
import { isArabicPage, pickText } from '../../../../core/services/product-text';
import { todayInAmman } from '../../../../core/services/stock-rules';
import { AvailabilityService } from '../../../../features/customer/rentals/availability.service';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { bufferOfProduct } from '../../../../core/integration/equipment-calendar';
import { availableKeepingOverdue } from '../../../../core/services/overdue-hold';
import { trustedRentals } from '../../../../core/services/record-identity';
import { buyLineId, checkBuy, checkRent, rentLineId } from '../product-rules';
import { filterProducts } from '../../../../core/services/product-search';
import { rentalColumn, requestError } from '../compare-rental';
import type { RentalColumn } from '../compare-rental';

/** PROD-05: compare up to three published products from approved companies. */
@Component({ selector: 'app-compare-products', standalone: false,
  templateUrl: './compare-products.component.html', styleUrls: ['./compare-products.component.css'] })
export class CompareProductsComponent {
  private readonly productsApi = inject(ProductService);
  private readonly companiesApi = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly availability = inject(AvailabilityService);
  private readonly rentalsApi = inject(RentalService);
  private readonly auth = inject(AuthService);
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);

  products: Product[] = [];
  companies = new Map<string, string>();
  selected: Product[] = [];
  loading = true;
  error = '';
  /** Up to three empty slots are shown instead; clicking one opens the picker. */
  readonly maxCompare = 3;
  /** Visual only: the searchable picker's text box and its open/closed state. */
  pickerQuery = '';
  pickerOpen = false;
  /** Visual only: hides rows where every selected product has the same value (or none at all). */
  showDifferencesOnly = false;

  /** PROD-05: optional rental dates. With both dates the table adds availability and the calculated rental cost of each product. */
  readonly today = todayInAmman();
  startDate = '';
  endDate = '';
  quantity = 1;
  dateError = '';
  datesBusy = false;
  columns = new Map<string, RentalColumn>();
  private datesRequest = 0;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const ids = (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, 3);
      this.selected = ids.map((id) => this.products.find((p) => p.id === id)).filter((p): p is Product => !!p);
      void this.checkDates();
    });
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [products, companies] = await Promise.all([this.productsApi.list(), this.companiesApi.listPublic()]);
      this.companies = new Map(companies.map((company) => [company.id, company.name]));
      this.products = products.filter((p) => p.status === 'published' && p.isActive && this.companies.has(p.companyId));
      const ids = (this.route.snapshot.queryParamMap.get('ids') ?? '').split(',').filter(Boolean).slice(0, 3);
      this.selected = ids.map((id) => this.products.find((p) => p.id === id)).filter((p): p is Product => !!p);
      void this.checkDates();
    } catch {
      this.error = 'Products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get choices(): Product[] { return this.products.filter((p) => !this.selected.some((item) => item.id === p.id)); }
  /** Always exactly maxCompare slots, so the comparison grid keeps equally-sized columns: a selected product, or null for an empty "Add product" card. */
  get slots(): (Product | null)[] {
    return Array.from({ length: this.maxCompare }, (_, i) => this.selected[i] ?? null);
  }
  /** Up to 8 matches for the picker's search box, newest/most-relevant first (filterProducts' own default order). */
  get pickerResults(): Product[] {
    if (this.selected.length >= this.maxCompare) return [];
    return filterProducts(this.choices, { text: this.pickerQuery }).slice(0, 8);
  }
  /** Same category as the first product picked, so the suggestions are actually comparable; a few popular picks before anything is selected. */
  get suggestions(): Product[] {
    const pool = this.choices;
    const categoryId = this.selected[0]?.categoryId;
    const ranked = categoryId ? pool.filter((p) => p.categoryId === categoryId) : pool;
    return (ranked.length ? ranked : pool).slice(0, 3);
  }
  pickProduct(product: Product): void {
    if (this.selected.length >= this.maxCompare || this.selected.some((p) => p.id === product.id)) return;
    this.update([...this.selected, product]);
    this.pickerQuery = '';
    this.pickerOpen = false;
  }
  /** Closes the picker dropdown on a click outside it, so it behaves like a normal searchable select. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.pickerOpen && !target.closest('.picker') && !target.closest('.empty-card')) this.pickerOpen = false;
  }
  /** An empty slot's "Add product" card opens the picker and brings the search box into view, since the slot can be far below it. */
  openPickerFromEmptySlot(): void {
    this.pickerOpen = true;
    const input = document.getElementById('compare-search') as HTMLInputElement | null;
    input?.scrollIntoView({ block: 'center' });
    setTimeout(() => input?.focus(), 0);
  }
  remove(id: string): void { this.update(this.selected.filter((p) => p.id !== id)); }
  private update(products: Product[]): void {
    this.selected = products;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ids: products.map((p) => p.id).join(',') || null }, queryParamsHandling: 'merge' });
  }
  /** True when dates are chosen and valid, so the rental rows are shown. */
  get datesChosen(): boolean {
    return !!this.startDate && !!this.endDate && !this.dateError;
  }

  /**
   * Availability (AvailabilityService, read only) and the rental cost (rentalCost) of every selected product on the chosen dates.
   * A newer check replaces an older one that is still running.
   */
  async checkDates(): Promise<void> {
    const request = { startDate: this.startDate, endDate: this.endDate, quantity: Number(this.quantity) };
    this.dateError = requestError(request);
    this.columns = new Map();
    if (!this.datesChosen || !this.selected.length) return;
    const id = ++this.datesRequest;
    this.datesBusy = true;
    try {
      const rows = await Promise.all(this.selected.map(async (product) => {
        const quick = rentalColumn(product, request, null);
        if (quick.error) return [product.id, quick] as const;
        let available: number | null = null;
        try {
          const [units, rentals] = await Promise.all([this.availability.availableUnits(product.id, request.startDate, request.endDate), this.rentalsApi.getByProduct(product.id)]);
          // the shared availability, and units that are out past their end date and not yet returned stay unavailable (core/services/overdue-hold.ts)
          available = Math.min(units, availableKeepingOverdue(product.stock.forRent, rentals as never, request.startDate, request.endDate, todayInAmman(), bufferOfProduct(product)));
        } catch {
          available = null; // shown as "could not be checked", never as free
        }
        return [product.id, rentalColumn(product, request, available)] as const;
      }));
      if (id === this.datesRequest) this.columns = new Map(rows);
    } finally {
      if (id === this.datesRequest) this.datesBusy = false;
    }
  }

  column(p: Product): RentalColumn | null {
    return this.columns.get(p.id) ?? null;
  }

  image(p: Product): string { return catalogPhoto(p); }
  company(p: Product): string { return this.companies.get(p.companyId) ?? 'Company unavailable'; }
  size(p: Product): string {
    const d = p.specs?.dimensions;
    return d && d.width > 0 && d.depth > 0 && d.height > 0 ? `${d.width} × ${d.depth} × ${d.height} ${d.unit}` : 'Not specified';
  }
  /** Products whose photo link did not load; they show the placeholder instead of a broken image. */
  readonly failedImages = new Set<string>();
  /** The product name in the language of the page. */
  label(p: Product): string { return pickText(p.name, p.nameAr, isArabicPage()); }
  weight(p: Product): string {
    const kg = unitCargo(p).weightKg;
    return kg === null ? 'Not specified' : `${kg} kg`;
  }
  stock(p: Product): string {
    return stockSummary(p); // the same pool rule as the listing, search and Details
  }
  inStock(p: Product): boolean { return saleUnits(p) > 0 || rentUnits(p) > 0; }
  /** The price shown next to a product in the picker/suggestions: whichever offer it has, sale first. */
  pickerPrice(p: Product): number | null { return p.sale?.price ?? p.rental?.dailyPrice ?? null; }

  // ---- Row visibility: "Hide specification rows when all compared products have missing values." ----
  get anySale(): boolean { return this.selected.some((p) => !!p.sale); }
  get anyRental(): boolean { return this.selected.some((p) => !!p.rental); }
  get anyWeeklyPrice(): boolean { return this.selected.some((p) => p.rental?.weeklyPrice != null); }
  get anyWeight(): boolean { return this.selected.some((p) => this.weight(p) !== 'Not specified'); }
  get anySize(): boolean { return this.selected.some((p) => this.size(p) !== 'Not specified'); }
  get anySpecDetails(): boolean { return this.selected.some((p) => !!p.specifications?.details); }

  // ---- "Add a 'Show differences only' toggle." A row with only one product, or with every product the same, is not a difference. ----
  private differs(getter: (p: Product) => string): boolean {
    if (this.selected.length < 2) return true;
    return new Set(this.selected.map(getter)).size > 1;
  }
  get companyDiffers(): boolean { return this.differs((p) => this.company(p)); }
  get salePriceDiffers(): boolean { return this.differs((p) => p.sale ? String(p.sale.price) : '—'); }
  get dailyRentalDiffers(): boolean { return this.differs((p) => p.rental ? String(p.rental.dailyPrice) : '—'); }
  get weeklyRentalDiffers(): boolean { return this.differs((p) => p.rental?.weeklyPrice != null ? String(p.rental.weeklyPrice) : '—'); }
  get conditionDiffers(): boolean { return this.differs((p) => p.condition); }
  get sizeDiffers(): boolean { return this.differs((p) => this.size(p)); }
  get weightDiffers(): boolean { return this.differs((p) => this.weight(p)); }
  get specDiffers(): boolean { return this.differs((p) => p.specifications?.details ?? ''); }
  get ratingDiffers(): boolean { return this.differs((p) => p.rating.count ? p.rating.avg.toFixed(1) : ''); }
  get stockDiffers(): boolean { return this.differs((p) => this.stock(p)); }

  // ---- "Highlight the lowest comparable price using a subtle green accent." Only meaningful with 2+ values to compare. ----
  private lowestId(values: (p: Product) => number | null): string | null {
    const priced = this.selected.map((p) => ({ id: p.id, value: values(p) })).filter((row): row is { id: string; value: number } => row.value != null);
    if (priced.length < 2) return null;
    return priced.reduce((min, row) => (row.value < min.value ? row : min)).id;
  }
  get lowestSalePriceId(): string | null { return this.lowestId((p) => p.sale?.price ?? null); }
  get lowestDailyRentalId(): string | null { return this.lowestId((p) => p.rental?.dailyPrice ?? null); }
  get lowestTotalId(): string | null {
    return this.lowestId((p) => this.column(p)?.cost?.total ?? null);
  }

  /** Not signed in: purchases and rentals still go in the cart (kept in this browser); sign in is asked at checkout. */
  get isGuest(): boolean { return !this.auth.user(); }
  /** A guest or a customer shops. A company, provider or admin account has no cart: it cannot check out. */
  private get canShop(): boolean {
    const user = this.auth.user();
    return !user || user.role === 'customer';
  }

  /** Buy one unit directly from the comparison row, the same rule Products Listing and Similar Products use. */
  async addToCart(product: Product): Promise<void> {
    if (!product.sale) return;
    if (!this.canShop) { this.toast.error('Only customer accounts can add items to a cart. Sign in with a customer account.'); return; }
    try {
      const user = this.auth.user();
      const lines = user ? ((await this.cart.get(user.id))?.items ?? []) : this.cart.guestItems();
      const check = checkBuy(product, 1, lines);
      if (check.error) { this.toast.error(check.error); return; }
      const line: CartLine = { lineId: buyLineId(product.id), productId: product.id, mode: 'buy', quantity: 1, rental: null, unitPriceAtAdd: product.sale.price, eventId: null, addedAt: new Date().toISOString() };
      if (user) await this.cart.add(user.id, line); else this.cart.addAsGuest(line);
      this.toast.success('Added to your cart');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The item could not be added. Please try again.');
    }
  }

  /** Rents using the dates and quantity already chosen above the table -- the same checkRent the Product Details page uses. */
  async rentNow(product: Product): Promise<void> {
    if (!product.rental) return;
    if (!this.datesChosen) { this.toast.error('Choose rental dates above first.'); return; }
    if (!this.canShop) { this.toast.error('Only customer accounts can add items to a cart. Sign in with a customer account.'); return; }
    try {
      const fetched = await this.rentalsApi.getByProduct(product.id).catch(() => null);
      if (fetched === null) { this.toast.error('Availability could not be checked. Please try again.'); return; }
      // INV-07: a rental whose stored product name no longer matches this product, and whose timing proves it predates
      // this product, belongs to a different, reused id -- never counted as holding this product's stock.
      const reservations = trustedRentals(fetched, [product]).rentals;
      const user = this.auth.user();
      const lines = user ? ((await this.cart.get(user.id))?.items ?? []) : this.cart.guestItems();
      const check = checkRent(product, { startDate: this.startDate, endDate: this.endDate, quantity: Number(this.quantity) }, reservations, lines);
      if (check.error) { this.toast.error(check.error); return; }
      const line: CartLine = {
        lineId: rentLineId(product.id, this.startDate, this.endDate), productId: product.id, mode: 'rent', quantity: Number(this.quantity),
        rental: { startDate: this.startDate, endDate: this.endDate }, unitPriceAtAdd: product.rental.dailyPrice, eventId: null, addedAt: new Date().toISOString(),
      };
      if (user) await this.cart.add(user.id, line); else this.cart.addAsGuest(line);
      this.toast.success('Added to your cart');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The item could not be added. Please try again.');
    }
  }
}
