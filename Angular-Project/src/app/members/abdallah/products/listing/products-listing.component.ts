import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product, ProductCondition } from '../../../../core/models/product.model';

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

  query = '';
  categoryId = '';
  companyId = '';
  location = '';
  offerType = '';
  condition = '';
  minPrice: number | null = null;
  maxPrice: number | null = null;
  minRating = 0;
  /** '' = all products, 'in-stock' = only products that can be bought or rented now. */
  availability = '';
  selectedDate = '';
  sort = 'newest';
  compareIds: string[] = [];

  toggleCompare(id: string): void {
    this.compareIds = this.compareIds.includes(id) ? this.compareIds.filter((item) => item !== id)
      : this.compareIds.length < 3 ? [...this.compareIds, id] : this.compareIds;
  }

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.query = q.get('q') ?? '';
    this.categoryId = q.get('category') ?? '';
    this.offerType = ['sale', 'rent'].includes(q.get('offer') ?? '') ? (q.get('offer') as string) : '';
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [products, categories] = await Promise.all([this.productsApi.list(), this.categoriesApi.listProducts()]);
      this.products = products;
      this.categories = categories;
      try {
        // company names come from the companies resource; only the companies that really have products are offered as a filter
        const owners = new Set(products.map((p) => p.companyId));
        const companies = await this.companiesApi.listPublic();
        this.companies = companies.filter((c) => owners.has(c.id)).map(({ id, name }) => ({ id, name }));
      } catch {
        this.companies = [];
      }
    } catch {
      this.error = 'Products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
      this.apply();
    }
  }

  /** Applies the search, the filters and the sort, and goes back to the first page of results. */
  apply(): void {
    const text = this.query.trim().toLowerCase();
    const city = this.location.trim().toLowerCase();
    this.results = this.products
      .filter((p) => {
        if (p.status !== 'published' || p.isActive === false) return false;
        if (this.availability === 'in-stock' && !this.inStock(p)) return false;
        if (this.categoryId && p.categoryId !== this.categoryId) return false;
        if (this.companyId && p.companyId !== this.companyId) return false;
        if (this.condition && p.condition !== this.condition) return false;
        if (city && !(p.location?.city ?? '').toLowerCase().includes(city)) return false;
        if (this.offerType === 'sale' && !p.sale) return false;
        if (this.offerType === 'rent' && !p.rental) return false;
        if (text && !`${p.name} ${p.nameAr} ${p.description} ${p.descriptionAr} ${p.tags.join(' ')}`.toLowerCase().includes(text)) return false;
        if ((p.rating?.avg ?? 0) < this.minRating) return false;
        if (this.minPrice != null || this.maxPrice != null) {
          const inRange = this.prices(p).some((x) => (this.minPrice == null || x >= this.minPrice) && (this.maxPrice == null || x <= this.maxPrice));
          if (!inRange) return false;
        }
        return true;
      })
      .sort((a, b) => this.compare(a, b));
    this.limit = this.pageSize;
  }

  get shown(): Product[] {
    return this.results.slice(0, this.limit);
  }

  /** Number of filters the shopper has set (not counting the sort). */
  get activeFilters(): number {
    return [this.query.trim(), this.categoryId, this.companyId, this.location.trim(), this.offerType, this.condition, this.availability, this.minPrice, this.maxPrice, this.minRating || '']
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

  /** A product can be bought or rented only when the company has units available. Stock is read, never changed. */
  inStock(p: Product): boolean {
    return p.isAvailable && p.availableQuantity > 0;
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

  /** The prices the shopper cares about: only the chosen offer when one is selected. */
  private prices(p: Product): number[] {
    const sale = this.offerType === 'rent' ? null : p.sale?.price;
    const rent = this.offerType === 'sale' ? null : p.rental?.dailyPrice;
    return [sale, rent].filter((x): x is number => x != null);
  }

  private compare(a: Product, b: Product): number {
    if (this.sort === 'rating') return (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0);
    if (this.sort === 'name') return a.name.localeCompare(b.name);
    if (this.sort === 'price-low' || this.sort === 'price-high') {
      const pa = Math.min(...this.prices(a)), pb = Math.min(...this.prices(b)); // no price = Infinity: always last
      if (pa === pb) return a.name.localeCompare(b.name);
      if (pa === Infinity) return 1;
      if (pb === Infinity) return -1;
      return this.sort === 'price-low' ? pa - pb : pb - pa;
    }
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || a.name.localeCompare(b.name);
  }
}
