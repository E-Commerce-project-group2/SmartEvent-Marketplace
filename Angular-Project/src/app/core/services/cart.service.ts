import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { Cart, CartLine } from '../models/cart.model';
import { NADA_MOCK_API } from './nada-mock-api';
import { isServiceLine } from '../integration/service-cart';
import type { CartServiceLine } from '../integration/service-cart';

const GUEST_CART_KEY = 'ensemble.guest-cart';
const CART_SYNC_KEY = 'ensemble.cart-changed';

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
  readonly count = computed(() => this.badgeLines().reduce((sum, line) => sum + line.quantity, 0) + this.serviceCount());
  readonly changed = signal(0);
  private pending: Promise<unknown> = Promise.resolve();

  constructor() {
    effect(() => {
      const userId = this.auth.user()?.id;
      if (userId) untracked(() => this.open(userId).catch(() => undefined));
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
    if (lines.some((item) => item.lineId === line.lineId)) return;
    this.validate(line);
    const items = [...lines, line];
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    this.guestLines.set(items);
  }

  async open(userId: string): Promise<Cart | null> {
    const guest = this.guestItems();
    if (guest.length === 0) return this.get(userId);
    const cart = await this.change(userId, (items) => [
      ...items,
      ...guest.filter((line) => !items.some((item) => item.lineId === line.lineId)),
    ]);
    const merged = new Set(guest.map((item) => item.lineId));
    const remaining = this.guestItems().filter((item) => !merged.has(item.lineId));
    if (remaining.length) localStorage.setItem(GUEST_CART_KEY, JSON.stringify(remaining));
    else localStorage.removeItem(GUEST_CART_KEY);
    this.guestLines.set(remaining);
    return cart;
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

  private guestItems(): CartLine[] {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(GUEST_CART_KEY) ?? '[]');
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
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
