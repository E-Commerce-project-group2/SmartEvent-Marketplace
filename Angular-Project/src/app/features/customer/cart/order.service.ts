import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  checkoutId?: string;
  eventId?: string | null;
  customerId: string;
  companyId: string;
  createdAt: string;
  status: string;
  items: { productId: string; nameSnapshot: string; quantity: number; unitPrice: number; lineTotal: number }[];
  pricing: { subtotal: number; deliveryFee: number; discount: number; total: number; currency: string };
  delivery: {
    method: string;
    address?: { line1: string; city: string } | null;
    expectedDate: string | null;
    deliveredAt: string | null;
  };
  payment?: {
    method: string;
    status: string;
    amount: number;
    currency: string;
    transactionRef: string;
  } | null;
  statusHistory: { status: string; at: string; byUserId?: string; note?: string }[];
}

export type OrderAction = 'confirmed' | 'shipped' | 'delivered' | 'completed' | 'cancelled';

export function orderActions(status: string, method: string): OrderAction[] {
  if (status === 'placed') return ['confirmed', 'cancelled'];
  if (status === 'confirmed') return [method === 'pickup' ? 'delivered' : 'shipped', 'cancelled'];
  if (status === 'shipped') return ['delivered'];
  if (status === 'delivered') return ['completed'];
  return [];
}


@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly auth = inject(AuthService);
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/orders';

  constructor(
    private http: HttpClient,
    private products: ProductService,
    private stock: StockService,
  ) {}

  create(body: object): Promise<OrderRecord> {
    return firstValueFrom(this.http.post<OrderRecord>(this.url, body));
  }

  async getById(id: string, customerId: string): Promise<OrderRecord | null> {
    try {
      const order = await firstValueFrom(
        this.http.get<OrderRecord>(`${this.url}/${encodeURIComponent(id)}`),
      );
      return order.customerId === customerId ? order : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async getByCompany(companyId: string): Promise<OrderRecord[]> {
    try {
      const orders = await firstValueFrom(
        this.http.get<OrderRecord[]>(this.url, { params: { companyId } }),
      );
      return orders.filter(order => order.companyId === companyId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async updateCompanyStatus(id: string, companyId: string, actorId: string, status: OrderAction): Promise<OrderRecord> {
    const url = `${this.url}/${encodeURIComponent(id)}`;
    const order = await firstValueFrom(this.http.get<OrderRecord>(url));
    if (order.companyId !== companyId) throw new Error('Order not found for your company.');
    if (!orderActions(order.status, order.delivery.method).includes(status)) {
      throw new Error('The order status has changed. Refresh and try again.');
    }

    const direction = status === 'confirmed' ? -1 : status === 'cancelled' && order.status === 'confirmed' ? 1 : 0;
    const units = new Map<string, number>();
    if (direction !== 0) {
      if (!order.items.length) throw new Error('This order has no products.');
      for (const item of order.items) {
        if (!item.productId || !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
          throw new Error('This order contains an invalid product or quantity.');
        }
        units.set(item.productId, (units.get(item.productId) ?? 0) + item.quantity);
      }
      for (const [productId, quantity] of units) {
        const product = await this.products.getById(productId);
        if (!product || product.companyId !== companyId) throw new Error('An order product is unavailable for your company.');
        if (direction === -1 && product.stock.forSale < quantity) {
          throw new Error(`Not enough sale stock for ${product.name}.`);
        }
      }
    }

    const changed: [string, number][] = [];
    let writingOrder = false;
    try {
      for (const [productId, quantity] of units) {
        if (direction === -1) await this.stock.reduce(productId, 'sale', quantity);
        else await this.stock.restore(productId, 'sale', quantity);
        changed.push([productId, quantity]);
      }
      const at = new Date().toISOString();
      const patch: Partial<OrderRecord> = {
        status,
        statusHistory: [...order.statusHistory, { status, at, byUserId: actorId, note: '' }],
      };
      if (status === 'delivered') patch.delivery = { ...order.delivery, deliveredAt: at };
      writingOrder = true;
      return await firstValueFrom(this.http.put<OrderRecord>(url, patch));
    } catch (error) {
      if (changed.length && writingOrder) {
        const latest = await firstValueFrom(this.http.get<OrderRecord>(url)).catch(() => null);
        if (latest?.status === status) return latest;
        if (!latest || latest.status !== order.status) throw new Error('Could not verify the order update. Check stock before trying again.');
      }
      try {
        for (const [productId, quantity] of changed.reverse()) {
          if (direction === -1) await this.stock.restore(productId, 'sale', quantity);
          else await this.stock.reduce(productId, 'sale', quantity);
        }
      } catch {
        throw new Error('Could not restore sale stock. Check inventory before trying again.');
      }
      throw error;
    }
  }


  async getByEvent(eventId: string): Promise<OrderRecord[]> {
    const customer = this.auth.user();
    if (!customer || customer.role !== 'customer' || !eventId) return [];
    const customerId = customer.id;

    try {
      const records = await firstValueFrom(
        this.http.get<OrderRecord[]>(this.url, { params: { eventId, customerId } }),
      );
      if (this.auth.user()?.id !== customerId) return [];
      return records.filter(record => record.eventId === eventId && record.customerId === customerId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async getByCustomer(customerId: string): Promise<OrderRecord[]> {
    try {
      const orders = await firstValueFrom(
        this.http.get<OrderRecord[]>(this.url, { params: { customerId } }),
      );
      // MockAPI can match part of an ID.
      return orders.filter(order => order.customerId === customerId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }
}
