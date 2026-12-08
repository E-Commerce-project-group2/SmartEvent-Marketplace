import { Component, Input, OnChanges, OnInit, inject } from '@angular/core';
import { CompanyService } from '../../../core/data/company.service';
import type { Category } from '../../../core/models/category.model';
import type { Product, ProductCondition, ProductOfferType } from '../../../core/models/product.model';
import { CategoryService } from '../../../core/services/category.service';
import { filterProducts, ofApprovedCompanies } from '../../../core/services/product-search';
import type { ProductSort } from '../../../core/services/product-search';
import { ProductService } from '../../../core/services/product.service';

/**
 * SRCH-01: the "Products" results of Advanced Search. The page (Companies search) passes the keyword and the city;
 * this section adds the product filters (category, offer, price, condition, availability) and the sort.
 */
@Component({
  selector: 'app-product-search-section',
  standalone: false,
  templateUrl: './product-search-section.component.html',
  styleUrls: ['./product-search-section.component.css'],
})
export class ProductSearchSectionComponent implements OnInit, OnChanges {
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);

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

  ngOnInit(): void {
    void this.load();
  }

  ngOnChanges(): void {
    this.apply();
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
    this.results = filterProducts(this.products, {
      text: this.text, location: this.city, categoryId: this.categoryId, offerType: this.offerType as ProductOfferType | '',
      condition: this.condition as ProductCondition | '', minPrice: this.minPrice, maxPrice: this.maxPrice, inStockOnly: this.inStockOnly, sort: this.sort as ProductSort,
    });
    this.shown = this.limit;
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
    return p.images?.[0]?.url ?? '';
  }

  inStock(p: Product): boolean {
    return p.isAvailable && p.availableQuantity > 0;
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
