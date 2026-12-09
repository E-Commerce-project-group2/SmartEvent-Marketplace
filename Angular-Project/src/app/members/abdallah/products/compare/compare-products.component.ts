import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Product } from '../../../../core/models/product.model';
import { unitCargo } from '../../../../core/services/cargo';
import { isArabicPage, pickText } from '../../../../core/services/product-text';

/** PROD-05: compare up to three published products from approved companies. */
@Component({ selector: 'app-compare-products', standalone: false,
  templateUrl: './compare-products.component.html', styleUrls: ['./compare-products.component.css'] })
export class CompareProductsComponent {
  private readonly productsApi = inject(ProductService);
  private readonly companiesApi = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  products: Product[] = [];
  companies = new Map<string, string>();
  selected: Product[] = [];
  candidateId = '';
  loading = true;
  error = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const ids = (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, 3);
      this.selected = ids.map((id) => this.products.find((p) => p.id === id)).filter((p): p is Product => !!p);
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
    } catch {
      this.error = 'Products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get choices(): Product[] { return this.products.filter((p) => !this.selected.some((item) => item.id === p.id)); }
  add(): void {
    const product = this.choices.find((p) => p.id === this.candidateId);
    if (!product || this.selected.length >= 3) return;
    this.update([...this.selected, product]);
    this.candidateId = '';
  }
  remove(id: string): void { this.update(this.selected.filter((p) => p.id !== id)); }
  private update(products: Product[]): void {
    this.selected = products;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ids: products.map((p) => p.id).join(',') || null }, queryParamsHandling: 'merge' });
  }
  image(p: Product): string { return p.images[0]?.url ?? ''; }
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
    if (!p.isAvailable || p.availableQuantity <= 0 || (p.stock.forSale <= 0 && p.stock.forRent <= 0)) return 'No verified units available';
    return `Reported: ${p.stock.forSale} for sale, ${p.stock.forRent} for rent. Confirm with company.`;
  }
}
