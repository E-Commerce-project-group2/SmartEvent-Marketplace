import { catalogPhoto } from '../catalog-photo';
import { hasUnits } from '../../../../core/services/offer-stock';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import { CartService } from '../../../../core/services/cart.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product, ProductCondition, ProductOfferType } from '../../../../core/models/product.model';
import type { CartLine } from '../../../../core/models/cart.model';
import { filterProducts, ofApprovedCompanies, priceRangeError } from '../../../../core/services/product-search';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { AiService } from '../../../../core/ai/services/ai.service';
import { prepareImage } from '../../../../core/ai/utils/media';
import { checkAvailability } from '../../ai/ai-availability';
import { aiSearchFailureNotice } from '../../ai/ai-suggestions';
import { searchByMeaning, searchByPhoto } from '../../ai/semantic-search';
import { LanguageService } from '../../../../core/i18n/language.service';
import { buyLineId, checkBuy, rentableOnDate } from '../product-rules';
import { todayInAmman } from '../../../../core/services/stock-rules';
import type { RentalReservation } from '../product-rules';
import type { ProductSort } from '../../../../core/services/product-search';
import { CATEGORY_ICON_PATHS, DEFAULT_CATEGORY_ICON } from './category-icons';

/** PROD-03 (UX redesign): a product listed within this many days of now gets the "New" badge. Not a business rule
 * recorded elsewhere, just this page's own, honest reading of "new" from the product's own createdAt. */
const NEW_WITHIN_DAYS = 14;

/** PROD-03 Products listing: search, filters, sorting and cards for products to buy or rent. */
@Component({
  selector: 'app-products-listing',
  standalone: false,
  templateUrl: './products-listing.component.html',
  styleUrls: ['./products-listing.component.css', './products-catalog-theme.css'],
})
export class ProductsListingComponent implements OnInit {
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly rentalsApi = inject(RentalService);
  private readonly ai = inject(AiService);
  private readonly language = inject(LanguageService);
  private readonly cartApi = inject(CartService);
  private readonly toast = inject(ToastService);
  /** Signed-in shoppers get Nada's wishlist toggle on every card. */
  readonly user = inject(AuthService).user;
  /** Id of the product whose "Add to cart" is in flight, so only that one card shows busy. */
  cartBusyId: string | null = null;

  readonly pageSizeOptions = [12, 24, 36];
  pageSize = 12;
  page = 1;
  readonly conditions: { value: ProductCondition; label: string }[] = [
    { value: 'new', label: 'New' },
    { value: 'like_new', label: 'Like new' },
    { value: 'good', label: 'Good' },
    { value: 'fair', label: 'Fair' },
  ];

  products: Product[] = [];
  categories: Category[] = [];
  companies: { id: string; name: string }[] = [];
  /** Filtered and sorted products. Recomputed by apply() whenever a filter or the sort changes. */
  results: Product[] = [];
  loading = true;
  error = '';
  /** Phones: the filter panel is collapsed until the Filters button is pressed. */
  filtersOpen = false;

  /** The page's own AI search (semantic text + photo), moved out of the sidebar into one dialog instead of living in both places. */
  aiSearchOpen = false;

  query = '';
  /** Carried through from ?eventId= so Product Details can preselect it; not a filter, so apply()/filterProducts() never sees it. */
  eventId = '';
  categoryId = '';
  companyId = '';
  location = '';
  offerType = '';
  condition = '';
  minPrice: number | null = null;
  maxPrice: number | null = null;
  priceError = '';
  minRating = 0;
  /** '' = all products, 'in-stock' = only products that can be bought or rented now. */
  availability = '';
  /** Event date filter: only products that can be rented on this day. Rentals are read once, when a date is first chosen. */
  selectedDate = '';
  dateError = '';
  get today(): string { return todayInAmman(); }
  private reservations: (RentalReservation & { productId: string })[] | null = null;
  sort = 'newest';
  compareIds: string[] = [];

  // ---- AI-PROD-05: search by meaning and by photo. A suggestion layer: the normal search and filters keep working without AI. ----
  aiOn = false;
  aiBusy = false;
  aiNotice = '';
  /** What the vision model saw in the shopper's photo. */
  aiSeen = '';
  /** Match score per product id while a meaning or photo search is active; null otherwise. */
  aiScores: Map<string, number> | null = null;
  private aiAbort: AbortController | null = null;

  /** PROD-12: published equipment packages. Shown under the products when no product filter is active, or on their own
   * when the "Packages" category shortcut/sidebar entry is chosen (PROD-03 redesign: categories give access to packages too). */
  packages: Product[] = [];
  showPackagesOnly = false;

  get visiblePackages(): Product[] {
    const text = this.query.trim().toLowerCase();
    if (!this.showPackagesOnly && (this.categoryId || this.companyId || this.selectedDate || this.minRating || this.minPrice != null || this.maxPrice != null || this.aiScores || this.offerType || this.condition)) return [];
    return this.packages.filter((p) => !text || `${p.name} ${p.nameAr}`.toLowerCase().includes(text));
  }

  /** The "Packages" shortcut/sidebar entry: shows every published package, hides the product grid. */
  selectPackagesOnly(): void {
    this.showPackagesOnly = true;
    this.categoryId = '';
    this.apply();
  }

  /** Any category (including "All categories") leaves the packages-only view. */
  selectCategory(id: string): void {
    this.showPackagesOnly = false;
    this.categoryId = id;
    this.apply();
  }

  toggleCompare(id: string): void {
    this.compareIds = this.compareIds.includes(id) ? this.compareIds.filter((item) => item !== id)
      : this.compareIds.length < 3 ? [...this.compareIds, id] : this.compareIds;
  }

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.query = q.get('q') ?? '';
    this.eventId = q.get('eventId') ?? '';
    this.categoryId = q.get('category') ?? '';
    this.offerType = ['sale', 'rent'].includes(q.get('offer') ?? '') ? (q.get('offer') as string) : '';
    this.companyId = q.get('company') ?? '';
    this.location = q.get('location') ?? '';
    this.condition = (['new', 'like_new', 'good', 'fair'] as const).includes(q.get('condition') as never) ? (q.get('condition') as string) : '';
    const minPrice = Number(q.get('minPrice'));
    this.minPrice = q.has('minPrice') && Number.isFinite(minPrice) ? minPrice : null;
    const maxPrice = Number(q.get('maxPrice'));
    this.maxPrice = q.has('maxPrice') && Number.isFinite(maxPrice) ? maxPrice : null;
    const minRating = Number(q.get('rating'));
    this.minRating = [0, 3, 4, 4.5].includes(minRating) ? minRating : 0;
    this.availability = ['in-stock', 'out-of-stock'].includes(q.get('availability') ?? '') ? (q.get('availability') as string) : '';
    this.sort = (['newest', 'name', 'price-low', 'price-high', 'rating', 'popular'] as const).includes(q.get('sort') as never) ? (q.get('sort') as string) : 'newest';
    void this.load();
  }

  /** Keeps every filter and the sort in the URL, so reloading or going back restores exactly what was showing. */
  private syncUrl(): void {
    void this.router.navigate([], {
      queryParams: {
        q: this.query || null, eventId: this.eventId || null, category: this.categoryId || null, offer: this.offerType || null,
        company: this.companyId || null, location: this.location || null, condition: this.condition || null,
        minPrice: this.minPrice ?? null, maxPrice: this.maxPrice ?? null, rating: this.minRating || null,
        availability: this.availability || null, sort: this.sort !== 'newest' ? this.sort : null,
      },
      replaceUrl: true,
    });
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [products, categories] = await Promise.all([this.productsApi.list(), this.categoriesApi.listProducts()]);
      // only products of approved companies are public; the company list also gives the names for the filter
      const companies = await this.companiesApi.listPublic();
      this.products = ofApprovedCompanies(products, new Set(companies.map((c) => c.id)));
      this.categories = categories;
      // PROD-12: published equipment packages of approved companies (a failure here never hides the products)
      this.packages = ofApprovedCompanies(await this.productsApi.listPackages().catch(() => []), new Set(companies.map((c) => c.id))).filter((p) => p.status === 'published' && p.isActive !== false);
      const owners = new Set(this.products.map((p) => p.companyId));
      this.companies = companies.filter((c) => owners.has(c.id)).map(({ id, name }) => ({ id, name }));
    } catch {
      this.error = 'Products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
      this.apply();
    }
  }

  /** Applies the search, the filters and the sort (the shared filterProducts helper) and goes back to the first page. */
  /** Reads the rentals of the companies in the list (once), then applies the date with the other filters. */
  async changeDate(): Promise<void> {
    this.dateError = '';
    if (this.selectedDate) {
      try {
        const lists = await Promise.all(this.companies.map((company) => this.rentalsApi.getByCompany(company.id)));
        this.reservations = lists.flat();
      } catch {
        this.dateError = 'Availability for this date could not be checked. Try again.';
        this.selectedDate = '';
      }
    }
    this.apply();
  }

  apply(): void {
    this.priceError = priceRangeError(this.minPrice, this.maxPrice);
    if (this.priceError) return;
    const date = this.selectedDate;
    const scores = this.aiScores;
    const found = filterProducts(this.products, {
      text: scores ? '' : this.query, categoryId: this.categoryId, companyId: this.companyId, location: this.location, offerType: this.offerType as ProductOfferType | '',
      condition: this.condition as ProductCondition | '', minPrice: this.minPrice, maxPrice: this.maxPrice, minRating: this.minRating,
      inStockOnly: this.availability === 'in-stock', outOfStockOnly: this.availability === 'out-of-stock', sort: this.sort as ProductSort,
    });
    const dated = date && this.reservations ? found.filter((product) => rentableOnDate(product, date, this.reservations!.filter((r) => r.productId === product.id))) : found;
    // with an AI search the products that matched by meaning stay, best match first; every other filter still applies
    this.results = scores ? dated.filter((p) => scores.has(p.id)).sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)) : dated;
    this.page = 1; // a new search, filter or sort always starts back at the first page
    this.syncUrl();
  }

  /** Typing in the search box: while AI search is on, the old ranking no longer matches the text, so the normal search shows until Search is pressed. */
  onQueryChange(): void {
    if (this.aiScores && !this.aiSeen) this.aiScores = null;
    this.aiNotice = '';
    this.apply();
  }

  async toggleAi(event?: Event): Promise<void> {
    const box = event?.target as HTMLInputElement | undefined;
    try {
      await this.switchAi();
    } finally {
      if (box) box.checked = this.aiOn; // the box shows what is really on, also when AI could not be switched on
    }
  }

  private async switchAi(): Promise<void> {
    if (this.aiOn) {
      this.aiOn = false;
      this.stopAi();
      if (!this.aiSeen) this.aiScores = null;
      this.aiNotice = '';
      this.apply();
      return;
    }
    const status = await checkAvailability(this.ai, 'embedding');
    if (!status.ok) {
      this.aiNotice = `AI search is not available. ${status.reason}`;
      return;
    }
    this.aiOn = true;
    this.aiNotice = '';
    if (this.query.trim()) await this.runAiSearch();
  }

  /** Ranks the products by the meaning of the search text. On any AI problem the normal search is shown with a notice. */
  async runAiSearch(): Promise<void> {
    if (!this.query.trim()) return;
    this.aiSeen = '';
    await this.aiJob(async (signal) => {
      const matches = await searchByMeaning(this.ai, this.query, this.products, this.categories, signal);
      return { scores: new Map(matches.map((m) => [m.product.id, m.score])), seen: '' };
    });
  }

  /** A photo becomes a description (vision model), which is matched by meaning. The photo is not stored or sent anywhere but the local model. */
  async onPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const status = await checkAvailability(this.ai, 'vision');
    const search = status.ok ? await checkAvailability(this.ai, 'embedding') : status;
    if (!search.ok) {
      this.aiNotice = `Search by photo is not available. ${search.reason}`;
      return;
    }
    await this.aiJob(async (signal) => {
      const image = await prepareImage(file);
      const found = await searchByPhoto(this.ai, image.base64, this.products, this.categories, signal);
      return { scores: new Map(found.matches.map((m) => [m.product.id, m.score])), seen: found.seen };
    });
    if (this.aiSeen && this.aiScores?.size) this.showPhotoMatches();
  }

  /** The dialog would cover the similar products, so it closes and the page moves to them. Other filters stay, but the packages-only view is left. */
  private showPhotoMatches(): void {
    this.aiSearchOpen = false;
    this.showPackagesOnly = false;
    setTimeout(() => document.querySelector('app-products-listing .results')?.scrollIntoView({ behavior: 'smooth' }), 100);
  }

  clearAi(): void {
    this.stopAi();
    this.aiScores = null;
    this.aiSeen = '';
    this.aiNotice = '';
    this.apply();
  }

  aiPercent(p: Product): number | null {
    const score = this.aiScores?.get(p.id);
    return score === undefined ? null : Math.round(score * 100);
  }

  private stopAi(): void {
    this.aiAbort?.abort();
    this.aiAbort = null;
    this.aiBusy = false;
  }

  private async aiJob(job: (signal: AbortSignal) => Promise<{ scores: Map<string, number>; seen: string }>): Promise<void> {
    this.stopAi();
    const abort = new AbortController();
    this.aiAbort = abort;
    this.aiBusy = true;
    this.aiNotice = '';
    try {
      const result = await job(abort.signal);
      if (abort.signal.aborted) return;
      this.aiScores = result.scores;
      this.aiSeen = result.seen;
      if (!result.scores.size) this.aiNotice = 'Nothing matched closely enough. Try other words or remove some filters.';
    } catch (error) {
      if (abort.signal.aborted) return;
      this.aiScores = null;
      this.aiSeen = '';
      this.aiNotice = aiSearchFailureNotice(error, this.language.lang());
    } finally {
      if (this.aiAbort === abort) { this.aiBusy = false; this.aiAbort = null; }
      this.apply();
    }
  }

  /** Filtering and sorting (apply()) runs first; this only slices the already-ordered results.length into the current page. */
  get shown(): Product[] {
    const start = (this.page - 1) * this.pageSize;
    return this.results.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.results.length / this.pageSize));
  }

  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  get showingFrom(): number {
    return this.results.length === 0 ? 0 : (this.page - 1) * this.pageSize + 1;
  }

  get showingTo(): number {
    return Math.min(this.page * this.pageSize, this.results.length);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.page) return;
    this.page = page;
  }

  previousPage(): void { this.goToPage(this.page - 1); }
  nextPage(): void { this.goToPage(this.page + 1); }

  changePageSize(size: number): void {
    this.pageSize = size;
    this.page = 1;
  }

  /** Carries ?eventId= onto a product's details link, so Product Details can preselect it. Null drops the param instead of writing it empty. */
  get productLinkParams(): Record<string, string> | null {
    return this.eventId ? { eventId: this.eventId } : null;
  }

  /** Number of filters the shopper has set (not counting the sort). */
  get activeFilters(): number {
    return [this.query.trim(), this.categoryId, this.companyId, this.location.trim(), this.offerType, this.condition, this.availability, this.selectedDate, this.minPrice, this.maxPrice, this.minRating || '']
      .filter((v) => v !== '' && v !== null).length;
  }

  clear(): void {
    this.query = this.categoryId = this.companyId = this.location = this.offerType = this.condition = this.availability = this.selectedDate = '';
    this.minPrice = this.maxPrice = null;
    this.minRating = 0;
    this.sort = 'newest';
    this.clearAi();
    this.aiOn = false;
    this.reservations = null;
    this.apply();
  }

  /** Name in the language of the page: Arabic when the page is Arabic and the record has an Arabic name. */
  private get arabic(): boolean {
    return document.documentElement.lang.startsWith('ar');
  }

  title(p: Product): string {
    return this.arabic && p.nameAr ? p.nameAr : p.name;
  }

  categoryName(id: string): string {
    const c = this.categories.find((x) => x.id === id);
    return c ? (this.arabic && c.nameAr ? c.nameAr : c.name) : 'Equipment';
  }

  /** A product can be bought or rented only when the company has units in a pool it offers (core/services/offer-stock.ts). Stock is read, never changed. */
  inStock(p: Product): boolean {
    return hasUnits(p, this.offerType === 'sale' || this.offerType === 'rent' ? this.offerType : '');
  }

  companyName(id: string): string {
    return this.companies.find((c) => c.id === id)?.name ?? 'Company unverified';
  }

  imageOf(p: Product): string {
    return catalogPhoto(p);
  }

  offerLabel(p: Product): string {
    return p.offerType === 'both' ? 'Sale + rental' : p.offerType === 'sale' ? 'For sale' : 'For rent';
  }

  /** The inline SVG path for a category's existing `icon` keyword (core/models/category.model.ts) -- the fallback
   * shown only when no product photo is available yet for that category's thumbnail (below). */
  iconPathFor(icon: string): string {
    return CATEGORY_ICON_PATHS[icon] ?? CATEGORY_ICON_PATHS[DEFAULT_CATEGORY_ICON];
  }

  /** A real product's own first photo as the category shortcut's thumbnail -- never a fabricated image. '' (no
   * product yet in that category) falls back to the category's icon in the template. */
  categoryThumbnail(categoryId: string): string {
    return catalogPhoto(this.products.find(p => p.categoryId === categoryId));
  }

  get allProductsThumbnail(): string {
    return catalogPhoto(this.products[0]);
  }

  get packagesThumbnail(): string {
    return catalogPhoto(this.packages[0]);
  }

  /** A compact label for the shortcut/sidebar tiles, derived from the category's own name -- filtering and the API
   * always use category.id/category.name; this only shortens what is displayed. */
  shortCategoryLabel(category: Category): string {
    const name = this.arabic && category.nameAr ? category.nameAr : category.name;
    if (!this.arabic) {
      const head = name.split(/[,&]/)[0].replace(/\s+(Equipment|Devices|Supplies)$/i, '').trim();
      if (head) return head;
    }
    return name.length > 16 ? `${name.slice(0, 15)}…` : name;
  }

  /** "New" only when the product's own createdAt says so (PROD-03 redesign rule 5: never a badge the data doesn't justify). */
  isNewProduct(p: Product): boolean {
    const created = Date.parse(p.createdAt);
    return Number.isFinite(created) && Date.now() - created <= NEW_WITHIN_DAYS * 24 * 60 * 60 * 1000;
  }

  /** Distinct cities already on today's products, for the location dropdown (selection, not manual typing). */
  get cityOptions(): string[] {
    const cities = new Set(this.products.map((p) => p.location?.city?.trim()).filter((c): c is string => !!c));
    return [...cities].sort((a, b) => a.localeCompare(b));
  }

  /** The price slider's top end: the highest sale or daily-rental price among today's products, rounded up for a clean handle. */
  get priceCeiling(): number {
    const prices = this.products.flatMap((p) => [p.sale?.price, p.rental?.dailyPrice]).filter((n): n is number => typeof n === 'number' && n > 0);
    const max = prices.length ? Math.max(...prices) : 1000;
    return Math.ceil(max / 50) * 50;
  }

  onMinPriceSlider(value: number): void {
    this.minPrice = Math.min(value, (this.maxPrice ?? this.priceCeiling) - 1);
    this.apply();
  }

  onMaxPriceSlider(value: number): void {
    this.maxPrice = Math.max(value, (this.minPrice ?? 0) + 1);
    this.apply();
  }

  /** Whether this product can be added to the cart directly from the card: an in-stock sale item, quantity 1. A
   * rent-only product still needs a rental date, so its card routes to Product Details instead (addToCart() below) --
   * nothing about quantity, rental dates, event selection or stock is bypassed, it is just chosen on the page that
   * already asks for it. */
  canAddDirectly(p: Product): boolean {
    return !!p.sale && hasUnits(p, 'sale');
  }

  /** Adds one unit to the cart (guest or signed-in customer, same as Product Details); a rent-only product is routed
   * to Product Details instead, where its date/quantity/event selection already lives. */
  async addToCart(p: Product): Promise<void> {
    if (!this.canAddDirectly(p)) {
      void this.router.navigate(['/products', p.id], { queryParams: this.productLinkParams });
      return;
    }
    const user = this.user();
    if (user && user.role !== 'customer') {
      this.toast.error('Only customer accounts can add items to a cart. Sign in with a customer account.');
      return;
    }
    this.cartBusyId = p.id;
    try {
      const cartLines = user ? ((await this.cartApi.get(user.id))?.items ?? []) : this.cartApi.guestItems();
      const check = checkBuy(p, 1, cartLines);
      if (check.error) { this.toast.error(check.error); return; }
      const line: CartLine = {
        lineId: buyLineId(p.id), productId: p.id, mode: 'buy', quantity: 1, rental: null,
        unitPriceAtAdd: p.sale!.price, eventId: this.eventId || null, addedAt: new Date().toISOString(),
      };
      if (user) await this.cartApi.add(user.id, line);
      else this.cartApi.addAsGuest(line);
      this.toast.success('Added to your cart');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The item could not be added. Please try again.');
    } finally {
      this.cartBusyId = null;
    }
  }
}
