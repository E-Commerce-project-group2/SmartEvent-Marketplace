import { catalogPhoto } from '../products/catalog-photo';
import { hasUnits } from '../../../core/services/offer-stock';
import { Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, inject } from '@angular/core';
import { AiService } from '../../../core/ai/services/ai.service';
import { CompanyService } from '../../../core/data/company.service';
import type { Category } from '../../../core/models/category.model';
import type { Product, ProductCondition, ProductOfferType } from '../../../core/models/product.model';
import { CategoryService } from '../../../core/services/category.service';
import { filterProducts, ofApprovedCompanies } from '../../../core/services/product-search';
import type { ProductSort } from '../../../core/services/product-search';
import { ProductService } from '../../../core/services/product.service';
import { SearchService } from '../../../core/services/search.service';
import type { HitSort, SearchHit } from '../../../core/services/search.service';
import { aiSearchFailureNotice } from '../ai/ai-suggestions';
import { checkAvailability } from '../ai/ai-availability';
import { searchByMeaning } from '../ai/semantic-search';
import { LanguageService } from '../../../core/i18n/language.service';

/**
 * SRCH-01: the "Products" results of Advanced Search. The page (Companies search) passes the keyword and the city;
 * this section adds the product filters (category, offer, price, condition, availability) and the sort.
 *
 * AI-PROD-05 reused here, not duplicated: the same `searchByMeaning` ranking Products Listing uses is applied to this
 * section's own product slice only. Services/venues/catering (`others`, from `SearchService.searchAll`) and companies (the
 * page's own results) keep their existing keyword matching, untouched. When AI is off, unavailable, or fails, this section
 * behaves exactly as it did before -- plain `filterProducts` text matching, no regression.
 */
@Component({
  selector: 'app-product-search-section',
  standalone: false,
  templateUrl: './product-search-section.component.html',
  styleUrls: ['./product-search-section.component.css'],
})
export class ProductSearchSectionComponent implements OnInit, OnChanges, OnDestroy {
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);
  private readonly searchApi = inject(SearchService);
  private readonly ai = inject(AiService);
  private readonly language = inject(LanguageService);

  /** Keyword and city come from the search form of the page. The section only shows results after the first search. */
  @Input() text = '';
  @Input() city = '';
  @Input() active = false;

  readonly limit = 12;
  readonly conditions: { value: ProductCondition; label: string }[] = [
    { value: 'new', label: 'New' }, { value: 'like_new', label: 'Like new' }, { value: 'good', label: 'Good' }, { value: 'fair', label: 'Fair' },
  ];

  products: Product[] = [];
  categories: Category[] = [];
  results: Product[] = [];
  shown = this.limit;
  loading = true;
  error = '';

  categoryId = '';
  offerType = '';
  condition = '';
  minPrice: number | null = null;
  maxPrice: number | null = null;
  inStockOnly = false;
  sort = 'rating';

  /** AI-PROD-05, reused: semantic ranking of this section's own products only. */
  aiOn = false;
  aiBusy = false;
  aiNotice = '';
  private aiScores: Map<string, number> | null = null;
  private aiAbort: AbortController | null = null;

  ngOnInit(): void {
    void this.load();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.aiOn && changes['text'] && !changes['text'].firstChange) { void this.runAiSearch(); return; }
    this.apply();
  }

  /** SRCH-01: services, venues and catering that match the same text, city and price range (SearchService.searchAll). A failed source shows nothing instead of blocking the products. */
  others: SearchHit[] = [];
  private othersRequest = 0;

  async loadOthers(): Promise<void> {
    const id = ++this.othersRequest;
    if (!this.active) { this.others = []; return; }
    const sort: HitSort = this.sort === 'newest' ? 'relevance' : (this.sort as HitSort);
    try {
      const result = await this.searchApi.searchAll({ text: this.text, city: this.city, minPrice: this.minPrice, maxPrice: this.maxPrice, sort });
      if (id === this.othersRequest) this.others = result.hits.filter((hit) => hit.kind === 'service' || hit.kind === 'venue' || hit.kind === 'catering');
    } catch {
      if (id === this.othersRequest) this.others = [];
    }
  }

  /** The translation key of a hit's kind (existing navigation labels). */
  kindKey(hit: SearchHit): string {
    return hit.kind === 'venue' ? 'nav.venues' : hit.kind === 'catering' ? 'nav.catering' : 'nav.services';
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [products, categories, companies] = await Promise.all([this.productsApi.list(), this.categoriesApi.listProducts(), this.companiesApi.listPublic()]);
      this.products = ofApprovedCompanies(products, new Set(companies.map((c) => c.id)));
      this.categories = categories;
    } catch {
      this.error = 'Products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
      this.apply();
    }
  }

  apply(): void {
    const scores = this.aiScores;
    const found = filterProducts(this.products, {
      text: scores ? '' : this.text, location: this.city, categoryId: this.categoryId, offerType: this.offerType as ProductOfferType | '',
      condition: this.condition as ProductCondition | '', minPrice: this.minPrice, maxPrice: this.maxPrice, inStockOnly: this.inStockOnly, sort: this.sort as ProductSort,
    });
    // with AI ranking on, the products that matched by meaning stay, best match first; every other filter still applies
    this.results = scores ? found.filter((p) => scores.has(p.id)).sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)) : found;
    this.shown = this.limit;
    void this.loadOthers();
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
      this.aiScores = null;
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
    if (this.text.trim()) await this.runAiSearch();
  }

  /** Ranks this section's own products by the meaning of the shared search text. On any AI problem the normal (keyword)
   * search is shown instead, with a notice -- never a raw error. */
  async runAiSearch(): Promise<void> {
    if (!this.text.trim()) { this.aiScores = null; this.apply(); return; }
    this.stopAi();
    const abort = new AbortController();
    this.aiAbort = abort;
    this.aiBusy = true;
    this.aiNotice = '';
    try {
      const matches = await searchByMeaning(this.ai, this.text, this.products, this.categories, abort.signal);
      if (abort.signal.aborted) return;
      this.aiScores = new Map(matches.map((m) => [m.product.id, m.score]));
      if (!this.aiScores.size) this.aiNotice = 'Nothing matched closely enough. Try other words or remove some filters.';
    } catch (error) {
      if (abort.signal.aborted) return;
      this.aiScores = null;
      this.aiNotice = aiSearchFailureNotice(error, this.language.lang());
    } finally {
      if (this.aiAbort === abort) { this.aiBusy = false; this.aiAbort = null; }
      this.apply();
    }
  }

  private stopAi(): void {
    this.aiAbort?.abort();
    this.aiAbort = null;
    this.aiBusy = false;
  }

  ngOnDestroy(): void {
    this.stopAi();
  }

  get page(): Product[] {
    return this.results.slice(0, this.shown);
  }

  categoryName(id: string): string {
    return this.categories.find((c) => c.id === id)?.name ?? 'Equipment';
  }

  offerLabel(p: Product): string {
    return p.offerType === 'both' ? 'Sale + rental' : p.offerType === 'sale' ? 'For sale' : 'For rent';
  }

  imageOf(p: Product): string {
    return catalogPhoto(p);
  }

  inStock(p: Product): boolean {
    return hasUnits(p, this.offerType === 'sale' || this.offerType === 'rent' ? this.offerType : '');
  }

  showMore(): void {
    this.shown += this.limit;
  }

  reset(): void {
    this.categoryId = this.offerType = this.condition = '';
    this.minPrice = this.maxPrice = null;
    this.inStockOnly = false;
    this.sort = 'rating';
    this.apply();
  }
}
