import { Component, OnInit, effect, inject, untracked } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Cart, CartLine } from '../../../../../core/models/cart.model';
import { CartService } from '../../../../../core/services/cart.service';
import { WishlistService } from '../../../../../core/services/wishlist.service';
import { CartCatalogService } from '../../../../../members/nada/cart/cart-catalog.service';
import type { CheckedCartLine } from '../../../../../members/nada/cart/cart-catalog.service';

@Component({
  selector: 'app-cart',
  standalone: false,
  templateUrl: './cart.component.html',
  styleUrls: ['../../../../../members/nada/ensemble-page.css', './cart.component.css'],
})
export class CartComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly carts = inject(CartService);
  private readonly wishlist = inject(WishlistService);
  private readonly catalog = inject(CartCatalogService);
  cart: Cart | null = null;
  loading = true;
  busy = false;
  error = '';
  checks = new Map<string, CheckedCartLine>();
  saved = new Set<string>();

  get items(): CartLine[] { return this.cart?.items ?? []; }
  get subtotal(): number { return this.items.reduce((total, item) => total + this.lineTotal(item), 0); }
  get unavailable(): boolean { return [...this.checks.values()].some((check) => check.status === 'unavailable'); }
  get unverified(): boolean { return [...this.checks.values()].some((check) => check.status === 'unverified'); }

  constructor() {
    effect(() => {
      if (this.carts.changed()) untracked(() => void this.load());
    });
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const user = this.auth.user();
      this.cart = user ? await this.carts.open(user.id) : null;
      this.checks = await this.catalog.check(this.items);
      this.saved = new Set(user ? this.wishlist.list(user.id).filter((item) => item.type === 'product').map((item) => item.refId) : []);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'The cart could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  days(item: CartLine): number {
    if (!item.rental) return 0;
    return Math.max(0, Math.round((Date.parse(item.rental.endDate) - Date.parse(item.rental.startDate)) / 86_400_000)) || 0;
  }

  lineTotal(item: CartLine): number {
    return this.unitPrice(item) * item.quantity * (item.mode === 'rent' ? this.days(item) : 1);
  }

  unitPrice(item: CartLine): number { return this.checks.get(item.lineId)?.price ?? item.unitPriceAtAdd; }

  async setQuantity(item: CartLine, input: HTMLInputElement): Promise<void> {
    const quantity = input.valueAsNumber;
    if (item.quantity === quantity) return;
    const saved = await this.save((userId) => this.carts.setQuantity(userId, item.lineId, quantity));
    if (!saved) input.value = String(item.quantity);
  }

  remove(item: CartLine): void {
    void this.save((userId) => this.carts.remove(userId, item.lineId));
  }

  toggleSaved(item: CartLine): void {
    const id = this.auth.user()?.id;
    if (!id) return;
    try {
      this.saved = new Set(this.wishlist.toggle(id, 'product', item.productId).filter((saved) => saved.type === 'product').map((saved) => saved.refId));
    } catch {
      this.error = 'The item could not be saved on this device.';
    }
  }

  private async save(operation: (userId: string) => Promise<Cart>): Promise<boolean> {
    const id = this.auth.user()?.id;
    if (!id || this.busy) return false;
    this.busy = true;
    this.error = '';
    try {
      this.cart = await operation(id);
      this.checks = await this.catalog.check(this.items);
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your cart could not be updated.';
      return false;
    } finally {
      this.busy = false;
    }
  }
}
