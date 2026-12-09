import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product, ProductCondition, ProductOfferType } from '../../../../core/models/product.model';
import { filterProducts, ofApprovedCompanies } from '../../../../core/services/product-search';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { rentableOnDate } from '../product-rules';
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
  private readonly rentalsApi = inject(RentalService);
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
  /** Event date filter: only products that can be rented on this day. Rentals are read once, when a date is first chosen. */
  selectedDate = '';
  dateError = '';
  private reservations: (RentalReservation & { productId: string })[] | null = null;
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
      // only products of approved companies are public; the company list also gives the names for the filter
      const companies = await this.companiesApi.listPublic();
      this.products = ofApprovedCompanies(products, new Set(companies.map((c) => c.id)));
      this.categories = categories;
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
    if (this.selectedDate && this.reservations === null) {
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
    const date = this.selectedDate;
    const found = filterProducts(this.products, {
      text: this.query, categoryId: this.categoryId, companyId: this.companyId, location: this.location, offerType: this.offerType as ProductOfferType | '',
      condition: this.condition as ProductCondition | '', minPrice: this.minPrice, maxPrice: this.maxPrice, minRating: this.minRating,
      inStockOnly: this.availability === 'in-stock', sort: this.sort as ProductSort,
    });
    this.results = date && this.reservations ? found.filter((product) => rentableOnDate(product, date, this.reservations!.filter((r) => r.productId === product.id))) : found;
    this.limit = this.pageSize;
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
}
