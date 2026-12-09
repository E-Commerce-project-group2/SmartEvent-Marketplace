import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CategoryService } from '../../../../core/services/category.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { CartService } from '../../../../core/services/cart.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import type { CartLine } from '../../../../core/models/cart.model';
import type { Product } from '../../../../core/models/product.model';
import type { CompanyRecord } from '../../../../core/data/user-company.models';

@Component({
  selector: 'app-product-details',
  standalone: false,
  templateUrl: './product-details.component.html',
  styleUrls: ['./product-details.component.css'],
})
export class ProductDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  product: Product | null = null;
  company: CompanyRecord | null = null;
  categoryName = '';
  similar: Product[] = [];
  selectedImage = 0;
  imageFailed = false;
  readonly today = new Date().toISOString().slice(0, 10);
  buyQty = 1;
  rentQty = 1;
  startDate = '';
  endDate = '';
  busy = false;
  cartMessage = '';
  cartError = '';
  loading = true;
  notFound = false;
  error = '';
  private requestId = 0;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(params.get('id') ?? '');
    });
  }

  async load(id: string): Promise<void> {
    const request = ++this.requestId;
    this.loading = true;
    this.error = '';
    this.notFound = false;
    this.product = null;
    this.company = null;
    this.similar = [];
    this.selectedImage = 0;
    this.imageFailed = false;
    this.cartMessage = this.cartError = '';
    this.buyQty = this.rentQty = 1;
    this.startDate = this.endDate = '';
    try {
      if (!id) { this.notFound = true; return; }
      const product = await this.productsApi.getById(id);
      if (request !== this.requestId) return;
      if (!product || product.status !== 'published' || !product.isActive) { this.notFound = true; return; }
      const company = await this.companiesApi.getById(product.companyId);
      if (request !== this.requestId) return;
      if (!company || company.status !== 'approved') { this.notFound = true; return; }
      this.product = product;
      this.company = company;
      const [categories, products] = await Promise.all([this.categoriesApi.listProducts(), this.productsApi.list()]);
      if (request !== this.requestId) return;
      this.categoryName = categories.find((category) => category.id === product.categoryId)?.name ?? 'Equipment';
      this.similar = products.filter((item) => item.id !== id && item.companyId === company.id &&
        item.categoryId === product.categoryId && item.status === 'published' && item.isActive).slice(0, 4);
    } catch {
      if (request === this.requestId) this.error = 'Product details could not be loaded. Please try again.';
    } finally {
      if (request === this.requestId) this.loading = false;
    }
  }

  selectImage(index: number): void { this.selectedImage = index; this.imageFailed = false; }
  retry(): void { void this.load(this.route.snapshot.paramMap.get('id') ?? ''); }
  get imageUrl(): string { return this.product?.images[this.selectedImage]?.url ?? ''; }
  get imageAlt(): string { return this.product?.images[this.selectedImage]?.alt || this.product?.name || 'Product photo'; }
  get conditionLabel(): string { return this.product?.condition.replace('_', ' ') ?? ''; }
  get dimensions(): string {
    const size = this.product?.specs?.dimensions;
    return size && size.width > 0 && size.depth > 0 && size.height > 0
      ? `${size.width} × ${size.depth} × ${size.height} ${size.unit}` : '';
  }
  get stockMessage(): string {
    if (!this.product) return '';
    if (this.product.stock.forSale <= 0 && this.product.stock.forRent <= 0) return 'No verified units are currently available.';
    return 'Confirm current stock and dates with the company before ordering.';
  }
  /** Units for sale are in stock and the product is available. */
  get canBuy(): boolean {
    return !!this.product?.sale && this.product.isAvailable && this.product.stock.forSale > 0;
  }

  get canRent(): boolean {
    return !!this.product?.rental && this.product.isAvailable && this.product.stock.forRent > 0;
  }

  /** Days = end date minus start date (the rule the team agreed for rentals). */
  get rentDays(): number {
    if (!this.startDate || !this.endDate) return 0;
    return Math.round((Date.parse(this.endDate) - Date.parse(this.startDate)) / 86400000);
  }

  get rentTotal(): number {
    return (this.product?.rental?.dailyPrice ?? 0) * (Number(this.rentQty) || 0) * Math.max(this.rentDays, 0);
  }

  async addBuy(): Promise<void> {
    const p = this.product;
    if (!p?.sale || !this.canBuy) return;
    const quantity = Number(this.buyQty);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > p.stock.forSale) {
      this.cartError = `Choose a quantity from 1 to ${p.stock.forSale}.`;
      return;
    }
    await this.addLine({ lineId: `buy-${p.id}`, productId: p.id, mode: 'buy', quantity, rental: null, unitPriceAtAdd: p.sale.price, eventId: null, addedAt: new Date().toISOString() });
  }

  async addRent(): Promise<void> {
    const p = this.product;
    if (!p?.rental || !this.canRent) return;
    const quantity = Number(this.rentQty);
    const { minDays, maxDays } = p.rental;
    if (!this.startDate || !this.endDate) this.cartError = 'Choose the first and the last day of the rental.';
    else if (this.startDate < this.today) this.cartError = 'The rental cannot start in the past.';
    else if (this.rentDays < minDays || this.rentDays > maxDays) this.cartError = `This product is rented for ${minDays} to ${maxDays} days.`;
    else if (!Number.isInteger(quantity) || quantity < 1 || quantity > p.stock.forRent) this.cartError = `Choose a quantity from 1 to ${p.stock.forRent}.`;
    else {
      this.cartError = '';
      await this.addLine({
        lineId: `rent-${p.id}-${this.startDate}-${this.endDate}`, productId: p.id, mode: 'rent', quantity, rental: { startDate: this.startDate, endDate: this.endDate },
        unitPriceAtAdd: p.rental.dailyPrice, eventId: null, addedAt: new Date().toISOString(),
      });
    }
  }

  /** Signed-in shoppers use the cart in MockAPI; guests use the cart in the browser (Nada's CartService). */
  private async addLine(line: CartLine): Promise<void> {
    this.busy = true;
    this.cartMessage = this.cartError = '';
    try {
      const user = this.auth.user();
      if (user) await this.cart.add(user.id, line);
      else this.cart.addAsGuest(line);
      this.cartMessage = 'Added to your cart.';
      this.toast.success('Added to your cart');
    } catch (error) {
      this.cartError = error instanceof Error ? error.message : 'The item could not be added. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  similarImage(product: Product): string { return product.images[0]?.url ?? ''; }
}
