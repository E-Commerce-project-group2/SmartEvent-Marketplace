import { catalogIllustration, catalogPhoto } from '../catalog-photo';
import { rentUnits, saleUnits } from '../../../../core/services/offer-stock';
import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CategoryService } from '../../../../core/services/category.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { CartService } from '../../../../core/services/cart.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { todayInAmman } from '../../../../core/services/stock-rules';
import { unitCargo } from '../../../../core/services/cargo';
import { isArabicPage, pickText } from '../../../../core/services/product-text';
import { buyLineId, checkBuy, checkRent, rentLineId } from '../product-rules';
import type { BuyCheck, RentCheck, RentalReservation } from '../product-rules';
import type { CartLine } from '../../../../core/models/cart.model';
import type { Product } from '../../../../core/models/product.model';
import type { CompanyRecord } from '../../../../core/data/user-company.models';
import { describePeriods } from '../../../../core/services/availability-periods';
import { trustedRentals } from '../../../../core/services/record-identity';

@Component({
  selector: 'app-product-details',
  standalone: false,
  templateUrl: './product-details.component.html',
  styleUrls: ['./product-details.component.css'],
})
export class ProductDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly rentalsApi = inject(RentalService);

  product: Product | null = null;
  /** PROD-12: set instead of `product` when the record is an equipment package. */
  packageProduct: Product | null = null;
  company: CompanyRecord | null = null;
  categoryName = '';
  categoryNameAr = '';
  similar: Product[] = [];
  selectedImage = 0;
  imageFailed = false;
  readonly today = todayInAmman();
  buyQty = 1;
  rentQty = 1;
  startDate = '';
  endDate = '';
  busy = false;
  cartMessage = '';
  cartError = '';
  /** Rentals of this product (what is already reserved). Null when they could not be read. */
  reservations: RentalReservation[] | null = [];
  /** The lines in the shopper's cart, read when the page opens and again before every add. */
  cartLines: CartLine[] = [];
  loading = true;
  notFound = false;
  error = '';
  private requestId = 0;
  /** Preselected from ?eventId= on arrival; AddToEventComponent itself clears it back to null if it isn't one of the signed-in customer's own events. */
  selectedEventId: string | null = null;
  /** Visual only: which information tab is open. */
  activeTab: 'specs' | 'reviews' | 'comments' = 'specs';
  /** Visual only: a brief crossfade when the shown photo changes. */
  photoFading = false;
  /** Visual only: fullscreen photo preview. */
  lightboxOpen = false;
  /** Visual only: a brief pulse on the total price when quantity or dates change. */
  totalPulsing = false;
  commentCount: number | null = null;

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
    this.packageProduct = null;
    this.company = null;
    this.similar = [];
    this.selectedImage = 0;
    this.imageFailed = false;
    this.cartMessage = this.cartError = '';
    this.reservations = [];
    this.cartLines = [];
    this.buyQty = this.rentQty = 1;
    this.startDate = this.endDate = '';
    this.selectedEventId = this.route.snapshot.queryParamMap.get('eventId');
    this.activeTab = 'specs';
    this.commentCount = null;
    try {
      if (!id) { this.notFound = true; return; }
      const product = await this.productsApi.getById(id);
      if (request !== this.requestId) return;
      if (!product || product.status !== 'published' || !product.isActive) { this.notFound = true; return; }
      const company = await this.companiesApi.getById(product.companyId);
      if (request !== this.requestId) return;
      if (!company || company.status !== 'approved') { this.notFound = true; return; }
      if (product.isPackage) { this.packageProduct = product; this.company = company; return; } // PROD-12: the package page does the rest
      this.product = product;
      this.company = company;
      void this.loadAvailability(product, request);
      const [categories, products] = await Promise.all([this.categoriesApi.listProducts(), this.productsApi.list()]);
      if (request !== this.requestId) return;
      const category = categories.find((item) => item.id === product.categoryId);
      this.categoryName = category?.name ?? 'Equipment';
      this.categoryNameAr = category?.nameAr ?? '';
      this.similar = products.filter((item) => item.id !== id && item.companyId === company.id &&
        item.categoryId === product.categoryId && item.status === 'published' && item.isActive).slice(0, 4);
    } catch {
      if (request === this.requestId) this.error = 'Product details could not be loaded. Please try again.';
    } finally {
      if (request === this.requestId) this.loading = false;
    }
  }

  selectImage(index: number): void {
    this.selectedImage = index;
    this.imageFailed = false;
    this.photoFading = true;
    setTimeout(() => { this.photoFading = false; }, 20);
  }
  previousImage(): void {
    const count = this.product?.images.length ?? 0;
    if (count > 1) this.selectImage((this.selectedImage - 1 + count) % count);
  }
  nextImage(): void {
    const count = this.product?.images.length ?? 0;
    if (count > 1) this.selectImage((this.selectedImage + 1) % count);
  }

  /** Visual only: a brief pulse on the total price, called whenever quantity or rental dates change. */
  pulseTotal(): void {
    this.totalPulsing = false;
    setTimeout(() => { this.totalPulsing = true; setTimeout(() => { this.totalPulsing = false; }, 250); }, 0);
  }

  /** Quantity steppers: stay within 1 and the same ceiling the number input already enforces. */
  stepBuyQty(delta: number): void {
    const max = this.buyCheck?.remaining ?? this.product?.stock.forSale ?? 1;
    this.buyQty = Math.min(Math.max(1, Number(this.buyQty) + delta), Math.max(1, max));
    this.pulseTotal();
  }
  stepRentQty(delta: number): void {
    const max = this.product?.stock.forRent ?? 1;
    this.rentQty = Math.min(Math.max(1, Number(this.rentQty) + delta), Math.max(1, max));
    this.pulseTotal();
  }
  retry(): void { void this.load(this.route.snapshot.paramMap.get('id') ?? ''); }
  get imageUrl(): string { return catalogPhoto(this.product, this.selectedImage); }
  readonly photo = catalogPhoto;
  get imageAlt(): string {
    const product = this.product;
    if (product && catalogIllustration(product, this.selectedImage)) return product.name + ' — illustration';
    return product?.images[this.selectedImage]?.alt || product?.name || 'Product photo';
  }
  get conditionLabel(): string { return this.product?.condition.replace('_', ' ') ?? ''; }
  get dimensions(): string {
    const size = this.product?.specs?.dimensions;
    return size && size.width > 0 && size.depth > 0 && size.height > 0
      ? `${size.width} × ${size.depth} × ${size.height} ${size.unit}` : '';
  }
  /** PROD-11: weight and size of one unit for delivery. Empty when nothing was entered. */
  get cargo(): { weight: string } {
    const weight = this.product ? unitCargo(this.product).weightKg : null;
    return { weight: weight !== null ? `${weight} kg` : '' };
  }
  /** Name, description and category in the language of the page (Arabic when the page is Arabic and the record has it). */
  get title(): string { return this.product ? pickText(this.product.name, this.product.nameAr, isArabicPage()) : ''; }
  get blurb(): string { return this.product ? pickText(this.product.description, this.product.descriptionAr, isArabicPage()) : ''; }
  get categoryLabel(): string { return pickText(this.categoryName, this.categoryNameAr, isArabicPage()); }
  /** A weekly price that gives no discount over 7 daily prices is a listing worth a second look (validateDraft refuses this on save, but an older record could still have it). */
  get weeklyPriceImplausible(): boolean {
    const rental = this.product?.rental;
    return !!rental && rental.weeklyPrice != null && rental.weeklyPrice >= rental.dailyPrice * 7;
  }
  /** The stock pill already shows "in stock" counts; this surfaces only the case that pill can't: nothing available at all. */
  get stockWarning(): string {
    const p = this.product;
    if (!p) return '';
    const sale = p.sale ? p.stock.forSale : 0;
    const rent = p.rental ? p.stock.forRent : 0;
    return sale <= 0 && rent <= 0 ? 'No verified units are currently available.' : '';
  }
  /** Units for sale are in stock and the product is available. */
  get canBuy(): boolean {
    return !!this.product && saleUnits(this.product) > 0;
  }

  /** Unit price x quantity: the same multiplication the cart's own lineTotal() does for a buy line (cart.component.ts). */
  get buyTotal(): number {
    return (this.product?.sale?.price ?? 0) * Number(this.buyQty);
  }

  /** PROD-01: "Available to rent from … until …" and the days the company keeps back. */
  get periodLines(): string[] {
    return this.product?.rental ? describePeriods(this.product.availability) : [];
  }

  /** Not signed in: purchases and rentals still go in the cart (kept in this browser); sign in is asked at checkout. */
  get isGuest(): boolean { return !this.auth.user(); }

  /** A guest or a customer shops. A company, provider or admin account has no cart: it cannot check out. */
  private get canShop(): boolean {
    const user = this.auth.user();
    return !user || user.role === 'customer';
  }

  get canRent(): boolean {
    return !!this.product && rentUnits(this.product) > 0;
  }

  /** Sale stock left after the units already in the cart. */
  get buyCheck(): BuyCheck | null {
    return this.product ? checkBuy(this.product, Number(this.buyQty), this.cartLines) : null;
  }

  /** Dates, quantity, availability and the price for the rental the shopper is filling in. Same functions as the checkout. */
  get rentCheck(): RentCheck | null {
    if (!this.product?.rental) return null;
    return checkRent(this.product, { startDate: this.startDate, endDate: this.endDate, quantity: Number(this.rentQty) }, this.reservations ?? [], this.cartLines);
  }

  /** Days = end date minus start date (the rule the team agreed for rentals). */
  get rentDays(): number {
    return this.startDate && this.endDate ? Math.max(this.rentCheck?.days ?? 0, 0) : 0;
  }

  /** The message under the rental form: why it cannot be added, or how many units are free. */
  get rentNote(): string {
    if (!this.startDate || !this.endDate) return '';
    if (this.reservations === null) return 'Availability could not be checked. Reload the page to try again.';
    return this.rentCheck?.error ?? '';
  }

  async addBuy(): Promise<void> {
    const p = this.product;
    if (!p?.sale || !this.canBuy) return;
    this.cartMessage = this.cartError = '';
    if (!this.canShop) { this.cartError = 'Only customer accounts can add items to a cart. Sign in with a customer account.'; return; }
    this.busy = true;
    try {
      await this.refreshCartLines(); // the cart may have changed in another tab or on another page
      const check = checkBuy(p, Number(this.buyQty), this.cartLines);
      if (check.error) { this.cartError = check.error; return; }
      await this.addLine({ lineId: buyLineId(p.id), productId: p.id, mode: 'buy', quantity: Number(this.buyQty), rental: null, unitPriceAtAdd: p.sale.price, eventId: this.selectedEventId, addedAt: new Date().toISOString() });
    } catch (error) {
      this.cartError = error instanceof Error ? error.message : 'The item could not be added. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  async addRent(): Promise<void> {
    const p = this.product;
    if (!p?.rental || !this.canRent) return;
    this.cartMessage = this.cartError = '';
    if (!this.canShop) { this.cartError = 'Only customer accounts can add items to a cart. Sign in with a customer account.'; return; }
    this.busy = true;
    try {
      const fetched = await this.rentalsApi.getByProduct(p.id).catch(() => null); // the latest reservations, not the ones from page load
      if (fetched === null) { this.reservations = null; this.cartError = 'Availability could not be checked. Please try again.'; return; }
      // INV-07: a rental whose stored product name no longer matches this product, and whose timing proves it predates
      // this product, belongs to a different, reused id — never counted as holding this product's stock.
      const reservations = trustedRentals(fetched, [p]).rentals;
      this.reservations = reservations;
      await this.refreshCartLines();
      const check = checkRent(p, { startDate: this.startDate, endDate: this.endDate, quantity: Number(this.rentQty) }, reservations, this.cartLines);
      if (check.error) { this.cartError = check.error; return; }
      await this.addLine({
        lineId: rentLineId(p.id, this.startDate, this.endDate), productId: p.id, mode: 'rent', quantity: Number(this.rentQty),
        rental: { startDate: this.startDate, endDate: this.endDate }, unitPriceAtAdd: p.rental.dailyPrice, eventId: this.selectedEventId, addedAt: new Date().toISOString(),
      });
    } catch (error) {
      this.cartError = error instanceof Error ? error.message : 'The item could not be added. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  private async loadAvailability(product: Product, request: number): Promise<void> {
    const [fetched] = await Promise.all([
      product.rental ? this.rentalsApi.getByProduct(product.id).catch(() => null) : Promise.resolve([]),
      this.refreshCartLines().catch(() => undefined),
    ]);
    // INV-07: same reused-id protection as addRent() above, applied consistently to the page-load path too.
    const reservations = fetched === null ? null : trustedRentals(fetched, [product]).rentals;
    if (request === this.requestId) this.reservations = reservations;
  }

  /** Signed-in shoppers have the cart in MockAPI; guests have it in the browser (Nada's CartService). */
  private async refreshCartLines(): Promise<void> {
    const user = this.auth.user();
    this.cartLines = user ? (await this.cart.get(user.id))?.items ?? [] : this.cart.guestItems();
  }

  /** Saves the line. The caller has already checked it and owns the busy flag. */
  private async addLine(line: CartLine): Promise<void> {
    const user = this.auth.user();
    if (user) await this.cart.add(user.id, line);
    else this.cart.addAsGuest(line);
    await this.refreshCartLines().catch(() => undefined);
    this.cartMessage = 'Added to your cart.';
    this.toast.success('Added to your cart');
  }

  similarImage(product: Product): string { return catalogPhoto(product); }

  /** Similar Products cards: real stock, matching Products Listing's own "Add to Cart" rule -- an in-stock sale item adds
   * directly; a rent-only item needs its own date/quantity selection, so the card routes there instead (same convention
   * as products-listing.component.ts's canAddDirectly()/addToCart()). */
  similarInStock(p: Product): boolean { return saleUnits(p) > 0 || rentUnits(p) > 0; }
  canAddSimilarDirectly(p: Product): boolean { return !!p.sale && saleUnits(p) > 0; }

  async addSimilarToCart(p: Product): Promise<void> {
    if (!this.canAddSimilarDirectly(p)) { void this.router.navigate(['/products', p.id]); return; }
    if (!this.canShop) { this.toast.error('Only customer accounts can add items to a cart. Sign in with a customer account.'); return; }
    try {
      const user = this.auth.user();
      const lines = user ? ((await this.cart.get(user.id))?.items ?? []) : this.cart.guestItems();
      const check = checkBuy(p, 1, lines);
      if (check.error) { this.toast.error(check.error); return; }
      const line: CartLine = { lineId: buyLineId(p.id), productId: p.id, mode: 'buy', quantity: 1, rental: null, unitPriceAtAdd: p.sale!.price, eventId: this.selectedEventId, addedAt: new Date().toISOString() };
      if (user) await this.cart.add(user.id, line);
      else this.cart.addAsGuest(line);
      this.toast.success('Added to your cart');
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The item could not be added. Please try again.');
    }
  }
}
