import { hasUnits } from '../../../../core/services/offer-stock';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product, ProductCondition, ProductOfferType } from '../../../../core/models/product.model';
import { filterProducts, ofApprovedCompanies, priceRangeError } from '../../../../core/services/product-search';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { AiService } from '../../../../core/ai/services/ai.service';
import { prepareImage } from '../../../../core/ai/utils/media';
import { checkAvailability } from '../../ai/ai-availability';
import { aiErrorMessage } from '../../ai/ai-suggestions';
import { searchByMeaning, searchByPhoto } from '../../ai/semantic-search';
import { rentableOnDate } from '../product-rules';
import { todayInAmman } from '../../../../core/services/stock-rules';
import type { RentalReservation } from '../product-rules';
import type { ProductSort } from '../../../../core/services/product-search';

/** PROD-03 Products listing: search, filters, sorting and cards for products to buy or rent. */
@Component({
  selector: 'app-products-listing',
  standalone: false,
  templateUrl: './products-listing.component.html',
  styleUrls: ['./products-listing.component.css'],
})
export class ProductsListingComponent implements OnInit {
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly rentalsApi = inject(RentalService);
  private readonly ai = inject(AiService);
  /** Signed-in shoppers get Nada's wishlist toggle on every card. */
  readonly user = inject(AuthService).user;

  readonly pageSize = 12;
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
  limit = this.pageSize;
  loading = true;
  error = '';
  /** Phones: the filter panel is collapsed until the Filters button is pressed. */
  filtersOpen = false;

  /** A centered dialog over this same page (no navigation away): edits a copy of the search fields it covers,
   * applied to this page's own query/filters through the same apply()/filterProducts() on Search, so nothing here
   * duplicates the sidebar filters or /products/search (that page still works for anyone who links to it directly). */
  advancedSearchOpen = false;
  advancedDraft = { query: '', categoryId: '', offerType: '', minPrice: null as number | null, maxPrice: null as number | null };

  openAdvancedSearch(): void {
    this.advancedDraft = { query: this.query, categoryId: this.categoryId, offerType: this.offerType, minPrice: this.minPrice, maxPrice: this.maxPrice };
    this.advancedSearchOpen = true;
  }

  resetAdvancedSearch(): void {
    this.advancedDraft = { query: '', categoryId: '', offerType: '', minPrice: null, maxPrice: null };
  }

  closeAdvancedSearch(): void {
    this.advancedSearchOpen = false;
  }

  /** Reuses the same price-range check the sidebar filters already use. */
  get advancedPriceError(): string {
    return priceRangeError(this.advancedDraft.minPrice, this.advancedDraft.maxPrice);
  }

  /** Applies the draft to this page's real filters (the event date and every filter not in the dialog stay as they are) and searches. */
  applyAdvancedSearch(): void {
    if (this.advancedPriceError) return;
    this.query = this.advancedDraft.query;
    this.categoryId = this.advancedDraft.categoryId;
    this.offerType = this.advancedDraft.offerType;
    this.minPrice = this.advancedDraft.minPrice;
    this.maxPrice = this.advancedDraft.maxPrice;
    this.advancedSearchOpen = false;
    this.apply();
  }

  query = '';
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

  /** PROD-12: published equipment packages. Shown under the products when no product filter is active. */
  packages: Product[] = [];

  get visiblePackages(): Product[] {
    const text = this.query.trim().toLowerCase();
    if (this.categoryId || this.companyId || this.selectedDate || this.minRating || this.minPrice != null || this.maxPrice != null || this.aiScores || this.offerType || this.condition) return [];
    return this.packages.filter((p) => !text || `${p.name} ${p.nameAr}`.toLowerCase().includes(text));
  }

  toggleCompare(id: string): void {
    this.compareIds = this.compareIds.includes(id) ? this.compareIds.filter((item) => item !== id)
      : this.compareIds.length < 3 ? [...this.compareIds, id] : this.compareIds;
  }

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.query = q.get('q') ?? '';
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
        q: this.query || null, category: this.categoryId || null, offer: this.offerType || null,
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
    this.limit = this.pageSize;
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
      this.aiNotice = `${aiErrorMessage(error)} Showing the normal search instead.`;
    } finally {
      if (this.aiAbort === abort) { this.aiBusy = false; this.aiAbort = null; }
      this.apply();
    }
  }

  get shown(): Product[] {
    return this.results.slice(0, this.limit);
  }

  /** Number of filters the shopper has set (not counting the sort). */
  get activeFilters(): number {
    return [this.query.trim(), this.categoryId, this.companyId, this.location.trim(), this.offerType, this.condition, this.availability, this.selectedDate, this.minPrice, this.maxPrice, this.minRating || '']
      .filter((v) => v !== '' && v !== null).length;
  }

  showMore(): void {
    this.limit += this.pageSize;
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
    return p.images?.[0]?.url ?? '';
  }

  offerLabel(p: Product): string {
    return p.offerType === 'both' ? 'Sale + rental' : p.offerType === 'sale' ? 'For sale' : 'For rent';
  }
}
