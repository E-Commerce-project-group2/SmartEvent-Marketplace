import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import type { ReportSale } from '../../../core/services/report.service';
import { refundMockPayment } from './mock-refund';
import type { MockRefund } from './mock-refund';
import { carrierPickedUpOrder, deliveredShipment, OrderShipmentService, withDeliveryGovernorate } from './order-shipment.service';
import { OrderRentalAlerts } from './order-rental-alerts';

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
    address?: { line1: string; city: string; governorate?: string | null } | null;
    expectedDate: string | null;
    deliveredAt: string | null;
  };
  payment?: {
    method: string;
    status: string;
    amount: number;
    currency: string;
    transactionRef: string;
    paidAt?: string;
    provider?: string;
    refunds?: MockRefund[];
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
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);
  private readonly alerts = inject(OrderRentalAlerts);
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/orders';

  constructor(
    private http: HttpClient,
    private products: ProductService,
    private stock: StockService,
  ) {}

  async create(body: object): Promise<OrderRecord> {
    // Only the signed-in customer places a transaction for themself (company, provider and admin accounts cannot buy). Client-side check only.
    const user = this.auth.user();
    if (!user || user.role !== 'customer' || String(user.id) !== String((body as { customerId?: unknown }).customerId ?? '')) {
      throw new Error('Only the signed-in customer can do this.');
    }
    const saved = await firstValueFrom(this.http.post<OrderRecord>(this.url, body));
    this.alerts.orderPlaced(saved);
    return saved;
  }

  async confirmPaidPurchase(order: OrderRecord): Promise<OrderRecord> {
    const customer = this.auth.user();
    if (customer?.role !== 'customer' || customer.id !== order.customerId || order.payment?.status !== 'paid') {
      throw new Error('Only the customer can complete this paid checkout.');
    }
    if (order.status !== 'placed') return order;
    return this.updateCompanyStatus(order.id, order.companyId, customer.id, 'confirmed');
  }

  async syncCarrierProgress(shipment: {
    orderId?: string | number | null;
    rentalId?: string | number | null;
    bookingId?: string | number | null;
    deliveryProviderCompanyId: string | number;
    supplierCompanyId: string | number;
    legType: string;
    status: string;
    pickedUpAt?: string | null;
    deliveredAt?: string | null;
  }): Promise<void> {
    const carrier = this.auth.user();
    if (carrier?.role !== 'service_provider' || String(carrier.companyId) !== String(shipment.deliveryProviderCompanyId)) return;
    if (!shipment.orderId || shipment.rentalId || shipment.bookingId || shipment.legType !== 'delivery') return;
    if (!['picked_up', 'in_transit', 'delivered'].includes(shipment.status)) return;

    const url = `${this.url}/${encodeURIComponent(shipment.orderId)}`;
    const order = await firstValueFrom(this.http.get<OrderRecord>(url));
    if (String(order.companyId) !== String(shipment.supplierCompanyId) || order.delivery.method !== 'delivery') return;
    if (order.status !== 'confirmed' && !(order.status === 'shipped' && shipment.status === 'delivered')) return;

    const history = [...order.statusHistory];
    const actor = carrier.id;
    const at = new Date().toISOString();
    if (order.status === 'confirmed') {
      history.push({ status: 'shipped', at: shipment.pickedUpAt || at, byUserId: actor, note: 'Carrier picked up the order.' });
    }
    const delivered = shipment.status === 'delivered';
    const deliveredAt = shipment.deliveredAt || at;
    if (delivered) {
      history.push({ status: 'delivered', at: deliveredAt, byUserId: actor, note: 'Carrier confirmed delivery.' });
    }
    const saved = await firstValueFrom(this.http.put<OrderRecord>(url, {
      status: delivered ? 'delivered' : 'shipped',
      statusHistory: history,
      ...(delivered ? { delivery: { ...order.delivery, deliveredAt } } : {}),
    }));
    this.alerts.orderChanged(order, saved);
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

  /**
   * DFD C41: the customer cancels their own order while the supplier has not confirmed it yet ('placed').
   * No stock was reserved at that point, so none is restored; the mock payment is marked refunded. After confirmation only the supplier can cancel.
   */
  async cancelByCustomer(id: string, customerId: string, reason: string): Promise<OrderRecord> {
    const url = `${this.url}/${encodeURIComponent(id)}`;
    const order = await firstValueFrom(this.http.get<OrderRecord>(url));
    if (order.customerId !== customerId) throw new Error('Order not found.');
    if (order.status !== 'placed') throw new Error('This order can no longer be cancelled here. Contact the supplier.');
    const note = reason.trim().slice(0, 250);
    const at = new Date().toISOString();
    const patch: Partial<OrderRecord> = {
      status: 'cancelled',
      statusHistory: [...order.statusHistory, { status: 'cancelled', at, byUserId: customerId, note: note || 'Cancelled by customer' }],
    };
    const payment = refundMockPayment(order.payment, 'order', order.id, 'Cancelled by customer', at);
    if (payment) patch.payment = payment;
    const saved = await firstValueFrom(this.http.put<OrderRecord>(url, patch));
    this.alerts.orderChanged(order, saved);
    return saved;
  }

  async getByCompany(companyId: string): Promise<OrderRecord[]> {
    try {
      const orders = await firstValueFrom(
        this.http.get<OrderRecord[]>(this.url, { params: { companyId } }),
      );
      return orders.filter(order => order.companyId === companyId).map(withDeliveryGovernorate);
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

    let carrierDeliveredAt: string | null | undefined;
    if ((status === 'shipped' || status === 'delivered') && order.delivery.method === 'delivery') {
      const shipments = await this.injector.get(OrderShipmentService).getLinked('order', id, companyId);
      if (status === 'shipped' && !carrierPickedUpOrder(shipments)) {
        throw new Error('Wait for the delivery provider to pick up the order.');
      }
      if (status === 'delivered') {
        const delivery = deliveredShipment(shipments, 'delivery');
        if (!delivery) throw new Error('Wait for the delivery provider to confirm delivery.');
        carrierDeliveredAt = delivery.deliveredAt;
      }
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
      if (status === 'delivered') patch.delivery = { ...order.delivery, deliveredAt: carrierDeliveredAt || at };
      if (status === 'cancelled') {
        const payment = refundMockPayment(order.payment, 'order', order.id, 'Cancelled by company', at);
        if (payment) patch.payment = payment;
      }
      writingOrder = true;
      const saved = await firstValueFrom(this.http.put<OrderRecord>(url, patch));
      this.alerts.orderChanged(order, saved);
      return saved;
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


  async companySalesReport(companyId: string): Promise<ReportSale[]> {
    const orders = await this.getByCompany(companyId);
    return orders.map(order => {
      const payment = order.payment;
      const cancelled = order.status === 'cancelled';
      let revenue = 0;
      if (!cancelled && payment?.currency === 'JOD' && ['paid', 'partially_refunded'].includes(payment.status) &&
          Number.isFinite(payment.amount)) {
        const refunded = (payment.refunds ?? []).reduce((total, refund) =>
          Number.isFinite(refund.amount) && refund.amount > 0 ? total + Math.round(refund.amount * 1000) : total, 0);
        revenue = Math.max(0, Math.round(payment.amount * 1000) - refunded) / 1000;
      }

      return {
        month: revenue > 0 ? (payment?.paidAt ?? order.createdAt).slice(0, 7) : '',
        revenue,
        items: order.items.map(item => ({
          productId: item.productId,
          name: item.nameSnapshot,
          revenue: revenue > 0 ? item.lineTotal : 0,
          requestedQuantity: cancelled ? 0 : item.quantity,
        })),
      };
    });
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
