import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { Cart, CartLine } from '../models/cart.model';
import { NADA_MOCK_API } from './nada-mock-api';
import { isServiceLine } from '../integration/service-cart';
import type { CartServiceLine } from '../integration/service-cart';
import { isCartLine, mergeCartLines } from './cart-merge';
import type { MergedLine } from './cart-merge';

const GUEST_CART_KEY = 'ensemble.guest-cart';
const CART_SYNC_KEY = 'ensemble.cart-changed';

/** What the last guest-cart merge did, so the cart page can say so. Nothing is ever dropped silently. */
export interface GuestMergeNotice {
  userId: string;
  /** Guest lines brought into the cart. */
  lines: MergedLine[];
  /** How many of them were added to a line the customer already had. */
  combined: number;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(NADA_MOCK_API);
  private readonly auth = inject(AuthService);
  private readonly activeCart = signal<Cart | null>(null);
  private readonly guestLines = signal(this.guestItems());
  private readonly badgeLines = computed(() => {
    const userId = this.auth.user()?.id;
    const cart = this.activeCart();
    return userId ? (cart?.userId === userId ? cart.items : []) : this.guestLines();
  });
  private readonly serviceCount = computed(() => {
    const userId = this.auth.user()?.id;
    const cart = this.activeCart();
    return userId && cart?.userId === userId ? this.serviceLines(cart).length : 0;
  });
  /** The guest cart as the cart page and the navbar read it. Only this browser holds it. */
  readonly guest = this.guestLines.asReadonly();
  /** Set when a guest cart was merged into a customer's cart; the cart page shows it and clears it. */
  readonly mergeNotice = signal<GuestMergeNotice | null>(null);
  readonly count = computed(() => this.badgeLines().reduce((sum, line) => sum + line.quantity, 0) + this.serviceCount());
  readonly changed = signal(0);
  private pending: Promise<unknown> = Promise.resolve();

  constructor() {
    effect(() => {
      const user = this.auth.user();
      // Only a customer account takes the guest cart. An admin, company or provider signing in leaves it where it is.
      if (user && user.role === 'customer') untracked(() => this.open(user.id).catch(() => undefined));
    }, { allowSignalWrites: true });
    const sync = (event: StorageEvent) => {
      if (event.key !== CART_SYNC_KEY && event.key !== GUEST_CART_KEY && event.key !== null) return;
      this.guestLines.set(this.guestItems());
      this.changed.update((revision) => revision + 1);
      const userId = this.auth.user()?.id;
      if (userId) void this.get(userId).catch(() => undefined);
    };
    window.addEventListener('storage', sync);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', sync));
  }

  async get(userId: string): Promise<Cart | null> {
    const carts = await this.api.list<Cart>('carts', { userId });
    const cart = carts.find((row) => row.userId === userId) ?? null;
    if (this.auth.user()?.id === userId) this.activeCart.set(cart);
    return cart;
  }

  add(userId: string, line: CartLine): Promise<Cart> {
    return this.change(userId, (items) => {
      if (items.some((item) => item.lineId === line.lineId)) throw new Error('This item is already in the cart.');
      return [...items, line];
    });
  }

  addAsGuest(line: CartLine): void {
    const lines = this.guestItems();
    if (lines.some((item) => item.lineId === line.lineId)) throw new Error('This item is already in the cart.');
    this.validate(line);
    this.saveGuest([...lines, line]);
  }

  /** The guest cart as a cart (no id, no user), so the cart page can show it like a customer's cart. */
  guestCart(): Cart {
    return { id: 'guest', userId: '', items: this.guestItems(), updatedAt: new Date().toISOString() };
  }

  setGuestQuantity(lineId: string, quantity: number): Cart {
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Enter a positive whole number.');
    this.saveGuest(this.guestItems().map((item) => item.lineId === lineId ? { ...item, quantity } : item));
    return this.guestCart();
  }

  removeGuest(lineId: string): Cart {
    this.saveGuest(this.guestItems().filter((item) => item.lineId !== lineId));
    return this.guestCart();
  }

  /**
   * The customer's cart. A customer who arrives with a guest cart gets it merged first: matching lines are added together,
   * different rental dates stay separate lines, and the guest cart is emptied only after the saved cart holds every line.
   * It runs in the same queue as every other write, so two pages opening the cart never merge the same lines twice.
   */
  async open(userId: string): Promise<Cart | null> {
    if (this.auth.user()?.role !== 'customer' || this.guestItems().length === 0) return this.get(userId);
    return this.enqueue(async () => {
      const guest = this.guestItems();
      if (guest.length === 0) return this.get(userId);
      const current = await this.get(userId);
      const merged = mergeCartLines(current?.items ?? [], guest);
      for (const item of merged.items) this.validate(item);
      const payload = { userId, items: merged.items, ...(current?.services ? { services: current.services } : {}), updatedAt: new Date().toISOString() };
      const saved = current ? await this.api.update<Cart>('carts', current.id, payload) : await this.api.create<Cart>('carts', payload);
      if (this.auth.user()?.id === userId) this.activeCart.set(saved);
      try { localStorage.setItem(CART_SYNC_KEY, crypto.randomUUID()); } catch { /* Remote save succeeded. */ }
      // the saved cart now holds every guest line: only now does the browser copy go
      const taken = new Set(guest.map((item) => item.lineId));
      this.saveGuest(this.guestItems().filter((item) => !taken.has(item.lineId)));
      this.mergeNotice.set({ userId, lines: merged.lines, combined: merged.combined });
      return saved;
    });
  }

  setQuantity(userId: string, lineId: string, quantity: number): Promise<Cart> {
    return this.change(userId, (items) => items.map((item) => item.lineId === lineId ? { ...item, quantity } : item));
  }

  remove(userId: string, lineId: string): Promise<Cart> {
    return this.change(userId, (items) => items.filter((item) => item.lineId !== lineId));
  }

  clear(userId: string): Promise<Cart> {
    return this.change(userId, () => []);
  }

  /** Service lines (CART-07). Same queue as the equipment lines, so two writes never overwrite each other. */
  serviceLines(cart: Cart | null): CartServiceLine[] {
    return (cart?.services ?? []).filter(isServiceLine);
  }

  addService(userId: string, line: CartServiceLine): Promise<Cart> {
    return this.changeServices(userId, (lines) => {
      if (lines.some((l) => l.lineId === line.lineId)) throw new Error('This service is already in the cart.');
      if (lines.some((l) => l.serviceId === line.serviceId && l.schedule.date === line.schedule.date && l.schedule.startTime === line.schedule.startTime)) {
        throw new Error('This service is already in the cart for the same date and time.');
      }
      return [...lines, line];
    });
  }

  removeService(userId: string, lineId: string): Promise<Cart> {
    return this.changeServices(userId, (lines) => lines.filter((l) => l.lineId !== lineId));
  }

  private changeServices(userId: string, update: (lines: CartServiceLine[]) => CartServiceLine[]): Promise<Cart> {
    const operation = this.pending.then(async () => {
      if (this.auth.user()?.id !== userId) throw new Error('Sign in again to change your cart.');
      const cart = await this.get(userId);
      const services = update(this.serviceLines(cart));
      const payload = { userId, items: cart?.items ?? [], services, updatedAt: new Date().toISOString() };
      const saved = cart ? await this.api.update<Cart>('carts', cart.id, payload) : await this.api.create<Cart>('carts', payload);
      if (this.auth.user()?.id === userId) this.activeCart.set(saved);
      try { localStorage.setItem(CART_SYNC_KEY, crypto.randomUUID()); } catch { /* Remote save succeeded. */ }
      return saved;
    });
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  /** The guest cart, read from the browser each time (another tab may have changed it). Entries that are not cart lines are skipped. */
  guestItems(): CartLine[] {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(GUEST_CART_KEY) ?? '[]');
      return Array.isArray(data) ? data.filter(isCartLine) : [];
    } catch {
      return [];
    }
  }

  private saveGuest(items: CartLine[]): void {
    try {
      if (items.length) localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
      else localStorage.removeItem(GUEST_CART_KEY);
    } catch {
      throw new Error('Your cart could not be saved on this device. Free some browser storage and try again.');
    }
    this.guestLines.set(items);
  }

  /** One write at a time, in order, whatever page asked. */
  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const operation = this.pending.then(job);
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  private change(userId: string, update: (items: CartLine[]) => CartLine[]): Promise<Cart> {
    const operation = this.pending.then(async () => {
      const cart = await this.get(userId);
      const items = update(cart?.items ?? []);
      for (const item of items) this.validate(item);
      // keep the service lines: they are written by changeServices() only
      const payload = { userId, items, ...(cart?.services ? { services: cart.services } : {}), updatedAt: new Date().toISOString() };
      const saved = cart ? await this.api.update<Cart>('carts', cart.id, payload) : await this.api.create<Cart>('carts', payload);
      if (this.auth.user()?.id === userId) this.activeCart.set(saved);
      try { localStorage.setItem(CART_SYNC_KEY, crypto.randomUUID()); } catch { /* Remote save succeeded. */ }
      return saved;
    });
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  private validate(item: CartLine): void {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new Error('Enter a positive whole number.');
    if (item.mode === 'rent' && (!item.rental || item.rental.startDate >= item.rental.endDate)) {
      throw new Error('Choose an end date after the start date.');
    }
  }
}
