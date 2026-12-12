import { catalogPhoto } from '../catalog-photo';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import type { CartLine } from '../../../../core/models/cart.model';
import type { Product } from '../../../../core/models/product.model';
import { CartService } from '../../../../core/services/cart.service';
import { ProductService } from '../../../../core/services/product.service';
import { todayInAmman } from '../../../../core/services/stock-rules';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { isArabicPage, pickText } from '../../../../core/services/product-text';
import { checkPackageBuy, checkPackageRent, packageCargo, packageCartLines } from '../package-rules';
import type { PackageItem } from '../package-rules';
import type { RentalReservation } from '../product-rules';

/**
 * PROD-12: the page body of an equipment package (Product Details shows it when the record is a package). The price, the
 * availability and the delivery weight are worked out from the component products by package-rules.ts, exactly as the cart and
 * checkout will charge them; "Add" puts one ordinary cart line per component, so the cart and checkout need no change.
 */
@Component({
  selector: 'app-package-details',
  standalone: false,
  templateUrl: './package-details.component.html',
  styleUrls: ['./package-details.component.css'],
})
export class PackageDetailsComponent implements OnChanges {
  private readonly productsApi = inject(ProductService);
  private readonly rentalsApi = inject(RentalService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  @Input({ required: true }) pack!: Product;

  readonly photo = catalogPhoto;
  readonly today = todayInAmman();
  components: Product[] = [];
  /** Rentals of every component by product id; null when they could not be read. */
  reservations: Record<string, RentalReservation[]> | null = {};
  cartLines: CartLine[] = [];
  loading = true;
  error = '';
  count = 1;
  startDate = '';
  endDate = '';
  busy = false;
  message = '';
  failure = '';

  async ngOnChanges(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const all = await this.productsApi.list();
      const ids = new Set(this.items.map((item) => item.productId));
      this.components = all.filter((p) => p.companyId === this.pack.companyId && ids.has(p.id));
      const rentable = this.components.filter((p) => !!p.rental);
      const rentals = await Promise.all(rentable.map((p) => this.rentalsApi.getByProduct(p.id).catch(() => null)));
      this.reservations = rentals.some((r) => r === null) ? null : Object.fromEntries(rentable.map((p, i) => [p.id, rentals[i] as RentalReservation[]]));
      await this.refreshCart();
    } catch {
      this.error = 'The package could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get items(): PackageItem[] { return this.pack.package?.items ?? []; }
  get title(): string { return pickText(this.pack.name, this.pack.nameAr, isArabicPage()); }
  get description(): string { return pickText(this.pack.description, this.pack.descriptionAr, isArabicPage()); }

  componentOf(item: PackageItem): Product | undefined { return this.components.find((p) => p.id === item.productId); }
  nameOf(p: Product): string { return pickText(p.name, p.nameAr, isArabicPage()); }

  /** Why the whole package cannot be offered (a product was archived, suspended or deleted), or ''. */
  get unavailable(): string {
    const check = checkPackageBuy(this.items, this.components, this.pack.companyId, 1, []);
    const problem = this.items.some((item) => !this.componentOf(item)) ? 'One of the products in this package is no longer available.' : '';
    return problem || (check.error && !this.canSell && !this.canRent ? check.error : '');
  }

  get canSell(): boolean { return this.items.length > 0 && this.items.every((item) => !!this.componentOf(item)?.sale); }
  get canRent(): boolean { return this.items.length > 0 && this.items.every((item) => !!this.componentOf(item)?.rental); }

  get buy() { return checkPackageBuy(this.items, this.components, this.pack.companyId, Number(this.count), this.cartLines); }

  get rent() {
    if (!this.startDate || !this.endDate || this.reservations === null) return null;
    return checkPackageRent(this.items, this.components, this.pack.companyId, { startDate: this.startDate, endDate: this.endDate, count: Number(this.count) }, this.reservations, this.cartLines);
  }

  get cargo() { return packageCargo(this.items, this.components, Math.max(1, Number(this.count) || 1)); }

  /** Not signed in: the package still goes in the cart (kept in this browser); sign in is asked at checkout. */
  get isGuest(): boolean { return !this.auth.user(); }

  async addBuy(): Promise<void> {
    await this.add('buy');
  }

  async addRent(): Promise<void> {
    await this.add('rent');
  }

  private async add(mode: 'buy' | 'rent'): Promise<void> {
    if (this.busy) return;
    this.message = this.failure = '';
    const account = this.auth.user();
    if (account && account.role !== 'customer') { this.failure = 'Only customer accounts can add items to a cart. Sign in with a customer account.'; return; }
    this.busy = true;
    try {
      await this.refreshCart(); // the cart may have changed in another tab
      const count = Number(this.count);
      if (mode === 'buy') {
        const check = checkPackageBuy(this.items, this.components, this.pack.companyId, count, this.cartLines);
        if (check.error) { this.failure = check.error; return; }
      } else {
        if (this.reservations === null) { this.failure = 'Availability could not be checked. Reload the page to try again.'; return; }
        const check = checkPackageRent(this.items, this.components, this.pack.companyId, { startDate: this.startDate, endDate: this.endDate, count }, this.reservations, this.cartLines);
        if (check.error) { this.failure = check.error; return; }
      }
      const lines = packageCartLines(this.items, this.components, count, mode, mode === 'rent' ? { startDate: this.startDate, endDate: this.endDate } : undefined);
      const user = this.auth.user();
      for (const line of lines) {
        if (user) await this.cart.add(user.id, line);
        else this.cart.addAsGuest(line);
      }
      await this.refreshCart().catch(() => undefined);
      this.message = `Added ${lines.length} products to your cart.`;
      this.toast.success('Package added to your cart');
    } catch (error) {
      this.failure = error instanceof Error ? error.message : 'The package could not be added. Some products may already be in your cart; check the cart.';
    } finally {
      this.busy = false;
    }
  }

  private async refreshCart(): Promise<void> {
    const user = this.auth.user();
    this.cartLines = user ? (await this.cart.get(user.id))?.items ?? [] : this.cart.guestItems();
  }
}
