import { stockSummary } from '../../../../core/services/offer-stock';
import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Product } from '../../../../core/models/product.model';
import { unitCargo } from '../../../../core/services/cargo';
import { isArabicPage, pickText } from '../../../../core/services/product-text';
import { todayInAmman } from '../../../../core/services/stock-rules';
import { AvailabilityService } from '../../../../features/customer/rentals/availability.service';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { bufferOfProduct } from '../../../../core/integration/equipment-calendar';
import { availableKeepingOverdue } from '../../../../core/services/overdue-hold';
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

  products: Product[] = [];
  companies = new Map<string, string>();
  selected: Product[] = [];
  candidateId = '';
  loading = true;
  error = '';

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
    return stockSummary(p); // the same pool rule as the listing, search and Details
  }
}
