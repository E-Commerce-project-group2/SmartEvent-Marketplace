import { ServiceCartService } from '../../../../../core/integration/service-cart.service';
import type { ServiceRequestResult } from '../../../../../core/integration/service-cart.service';
import type { CartServiceLine } from '../../../../../core/integration/service-cart';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { Component, DestroyRef, OnInit, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Cart, CartLine } from '../../../../../core/models/cart.model';
import { CartService } from '../../../../../core/services/cart.service';
import { WishlistService } from '../../../../../core/services/wishlist.service';
import { CartCatalogService } from '../../../../../members/nada/cart/cart-catalog.service';
import type { CheckedCartLine } from '../../../../../members/nada/cart/cart-catalog.service';
import { rentalCost } from '../../../rentals/rental-estimate';
import { EventService } from '../../../events/services/event.service';
import type { EventModel } from '../../../events/models/event.model';
import { cartEventGuidance } from '../../../../../members/nada/cart/cart-event-guidance';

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
  private readonly eventService = inject(EventService);
  private readonly router = inject(Router);
  private readonly pendingQuantities = new Map<string, number>();
  private quantityTimer?: ReturnType<typeof setTimeout>;
  private quantitySave?: Promise<boolean>;
  confirmingCheckout = false;
  private guidanceRequest = 0;
  private accessibleEvents: EventModel[] = [];
  guidanceStatus: 'idle' | 'loading' | 'failed' = 'idle';
  cart: Cart | null = null;
  loading = true;
  busy = false;
  error = '';
  checks = new Map<string, CheckedCartLine>();
  saved = new Set<string>();

  get items(): CartLine[] {
    const items = this.cart?.items ?? [];
    return this.pendingQuantities.size ? items.map(item => ({
      ...item, quantity: this.pendingQuantities.get(item.lineId) ?? item.quantity,
    })) : items;
  }
  get updatingQuantity(): boolean { return !!this.quantitySave || this.pendingQuantities.size > 0; }
  /** Not signed in: the cart is the one kept in this browser. Viewing, changing and removing work the same; checkout asks for sign in. */
  get isGuest(): boolean { return !this.auth.user(); }
  /** Set after a guest cart was merged into this customer's cart; the page says what happened. */
  readonly mergeNotice = this.carts.mergeNotice;
  dismissMergeNotice(): void { this.carts.mergeNotice.set(null); }
  productName(lineId: string): string { return this.checks.get(lineId)?.product?.name ?? ''; }
  private readonly serviceCart = inject(ServiceCartService);
  private readonly services = inject(ServiceCatalogService);
  serviceNames: Record<string, string> = {};
  serviceResults: ServiceRequestResult[] = [];
  get serviceItems(): CartServiceLine[] { return this.carts.serviceLines(this.cart); }

  private async loadServiceNames(): Promise<void> {
    for (const line of this.serviceItems) {
      if (this.serviceNames[line.serviceId]) continue;
      try {
        const s = await this.services.getById(line.serviceId);
        if (s) this.serviceNames[line.serviceId] = s.name;
      } catch { /* the line still shows its id */ }
    }
  }

  async removeService(lineId: string): Promise<void> {
    const user = this.auth.user();
    if (!user || this.busy || this.updatingQuantity) return;
    this.busy = true;
    try {
      this.cart = await this.carts.removeService(user.id, lineId);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The service could not be removed.';
    } finally {
      this.busy = false;
    }
  }

  async requestServices(): Promise<void> {
    const user = this.auth.user();
    if (!user || this.busy || this.updatingQuantity) return;
    this.busy = true;
    this.error = '';
    try {
      this.serviceResults = await this.serviceCart.requestAll();
      this.cart = await this.carts.get(user.id);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The booking requests could not be sent.';
    } finally {
      this.busy = false;
    }
  }
  get subtotal(): number { return this.items.reduce((total, item) => total + this.lineTotal(item), 0); }
  get rentalCharges(): { delivery: number; deposit: number } | null {
    const rentals = this.items.filter(item => item.mode === 'rent');
    if (!rentals.length) return null;
    let delivery = 0;
    let deposit = 0;
    for (const item of rentals) {
      const estimate = this.rentalEstimate(item);
      if (!estimate) return null;
      delivery += estimate.deliveryFee;
      deposit += estimate.deposit;
    }
    return { delivery, deposit };
  }
  get supplierGroups(): { id: string | null; name: string; items: CartLine[] }[] {
    const groups = new Map<string | null, { id: string | null; name: string; items: CartLine[] }>();
    for (const item of this.items) {
      const supplier = this.checks.get(item.lineId)?.supplier;
      const id = supplier?.id ?? null;
      const group = groups.get(id) ?? { id, name: supplier?.name ?? 'Supplier unavailable', items: [] };
      group.items.push(item);
      groups.set(id, group);
    }
    return [...groups.values()];
  }
  get unavailable(): boolean { return [...this.checks.values()].some((check) => check.status === 'unavailable'); }
  get unverified(): boolean { return [...this.checks.values()].some((check) => check.status === 'unverified'); }
  get eventGuidance() {
    if (this.auth.user()?.id !== this.cart?.userId) return [];
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
    return cartEventGuidance(this.accessibleEvents, this.items, today);
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.quantityTimer));
    effect(() => {
      if (this.carts.changed()) untracked(() => void this.load());
    });
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    const request = ++this.guidanceRequest;
    this.accessibleEvents = [];
    this.guidanceStatus = 'idle';
    try {
      const user = this.auth.user();
      this.cart = user ? await this.carts.open(user.id) : this.carts.guestCart();
      this.checks = await this.catalog.check(this.items);
      void this.loadServiceNames();
      this.saved = new Set(user ? this.wishlist.list(user.id).filter((item) => item.type === 'product').map((item) => item.refId) : []);
      if (user && this.items.some(item => item.eventId)) void this.loadEventGuidance(user.id, request);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'The cart could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  private async loadEventGuidance(userId: string, request: number): Promise<void> {
    this.guidanceStatus = 'loading';
    const current = () => request === this.guidanceRequest && this.auth.user()?.id === userId;
    try {
      const events = await firstValueFrom(this.eventService.getAccessibleEvents(userId));
      if (current()) {
        this.accessibleEvents = events;
        this.guidanceStatus = 'idle';
      }
    } catch {
      if (current()) this.guidanceStatus = 'failed';
    }
  }

  days(item: CartLine): number {
    if (!item.rental) return 0;
    return Math.max(0, Math.round((Date.parse(item.rental.endDate) - Date.parse(item.rental.startDate)) / 86_400_000)) || 0;
  }

  lineTotal(item: CartLine): number {
    return this.rentalEstimate(item)?.subtotal ?? this.unitPrice(item) * item.quantity * (item.mode === 'rent' ? this.days(item) : 1);
  }

  private rentalEstimate(item: CartLine) {
    const terms = this.checks.get(item.lineId)?.rentalTerms;
    const days = this.days(item);
    return item.mode === 'rent' && terms && days > 0 &&
      Number.isFinite(terms.deliveryFee) && terms.deliveryFee >= 0 &&
      Number.isFinite(terms.deposit) && terms.deposit >= 0
      ? rentalCost(terms, days, item.quantity, true) : null;
  }

  unitPrice(item: CartLine): number { return this.checks.get(item.lineId)?.price ?? item.unitPriceAtAdd; }

  setQuantity(item: CartLine, input: HTMLInputElement): void {
    const quantity = input.valueAsNumber;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || item.quantity === quantity) return;
    this.pendingQuantities.set(item.lineId, quantity);
    clearTimeout(this.quantityTimer);
    this.quantityTimer = setTimeout(() => void this.flushQuantities(), 350);
  }

  private async flushQuantities(): Promise<boolean> {
    clearTimeout(this.quantityTimer);
    if (this.quantitySave) return this.quantitySave;
    if (!this.pendingQuantities.size) return true;
    const originalCart = this.cart;
    if (!originalCart) return false;

    const result = this.save(async userId => {
      while (this.pendingQuantities.size) {
        for (const [lineId, quantity] of [...this.pendingQuantities]) {
          this.cart = userId
            ? await this.carts.setQuantity(userId, lineId, quantity)
            : this.carts.setGuestQuantity(lineId, quantity);
          if (this.pendingQuantities.get(lineId) === quantity) this.pendingQuantities.delete(lineId);
        }
        this.checks = await this.catalog.check(this.cart?.items ?? []);
      }
      return this.cart ?? originalCart;
    }, false);
    this.quantitySave = result;
    try {
      const saved = await result;
      if (!saved) this.pendingQuantities.clear();
      return saved;
    } finally {
      this.quantitySave = undefined;
    }
  }

  async confirmCheckout(dialog: HTMLDialogElement): Promise<void> {
    if (this.confirmingCheckout) return;
    this.confirmingCheckout = true;
    try {
      const saved = await this.flushQuantities();
      if (!dialog.open) return;
      dialog.close();
      if (saved && this.items.length && !this.unavailable && !this.unverified) {
        await this.router.navigate(['/cart/checkout']);
      }
    } finally {
      this.confirmingCheckout = false;
    }
  }

  remove(item: CartLine): void {
    if (this.updatingQuantity) return;
    void this.save(async (userId) => userId ? this.carts.remove(userId, item.lineId) : this.carts.removeGuest(item.lineId));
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

  private async save(operation: (userId: string | null) => Promise<Cart>, recheck = true): Promise<boolean> {
    const id = this.auth.user()?.id ?? null;
    if (this.busy) return false;
    this.busy = true;
    this.error = '';
    try {
      this.cart = await operation(id);
      if (recheck) this.checks = await this.catalog.check(this.items);
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your cart could not be updated.';
      return false;
    } finally {
      this.busy = false;
    }
  }
}
