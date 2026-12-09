import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
import { ProductService } from '../../../core/services/product.service';
import { availableQuantity } from './rental-estimate';
import { refundMockPayment } from '../cart/mock-refund';
import type { MockRefund } from '../cart/mock-refund';
import { OrderRentalAlerts } from '../cart/order-rental-alerts';
import { calculateReturnSettlement, returnDateInJordan } from './rental-return-settlement';
import type { ReturnSettlement } from './rental-return-settlement';
import type { RentalTerms } from './rental-estimate';

export interface RentalProduct {
  id: string;
  name: string;
  companyId: string;
  offerType: string;
  status: string;
  stock: { forRent: number };
  rental: RentalTerms | null;
}

const demoProduct: RentalProduct = {
  id: '5',
  name: 'Chiavari Gold Chair',
  companyId: '1',
  offerType: 'both',
  status: 'published',
  stock: { forRent: 200 },
  rental: {
    dailyPrice: 2,
    weeklyPrice: 11,
    minDays: 1,
    maxDays: 30,
    deliveryFee: 5,
    lateFeePerDay: 4,
    deposit: 30,
    terms: [
      'Chairs must be returned clean and stacked.',
      'Damaged or missing chairs are charged at the sale price.',
      'Deposit is refunded within 3 days of a clean return.',
    ],
  },
};

export type RentalAction = 'approved' | 'rejected' | 'delivered' | 'returned';

export interface RentalRecord {
  id: string;
  rentalNumber: string;
  checkoutId?: string;
  eventId?: string | null;
  customerId: string;
  productId: string;
  companyId: string;
  payment?: {
    amount: number;
    currency: string;
    method: string;
    status: string;
    transactionRef: string;
    provider?: string;
    refunds?: MockRefund[];
  };
  productSnapshot: { name: string };
  pricing?: { total: number; currency: string; depositStatus?: string | null; deposit?: number; lateFeePerDay?: number };
  quantity: number;
  period: { startDate: string; endDate: string };
  delivery: {
    method: string;
    deliveryDate: string | null;
    returnDate: string | null;
    actualReturnDate?: string | null;
    address?: { line1: string; city: string } | null;
  };
  status: string;
  returnCheck?: { conditionBefore: string; conditionAfter: string; damageCharge: number; notes: string; settlement?: ReturnSettlement };
  statusHistory: { status: string; at: string; byUserId?: string; note?: string }[];
}

// The map proposes free cancellation at least 72 hours before handover.
// MockAPI stores date-only handover dates, so use midnight in Jordan.
export function canCancelRental(rental: RentalRecord, now = Date.now()): boolean {
  if (!['pending', 'approved'].includes(rental.status) || rental.delivery.actualReturnDate) return false;
  const date = rental.delivery.deliveryDate ?? rental.period.startDate;
  const handover = Date.parse(date.slice(0, 10) + 'T00:00:00+03:00');
  return Number.isFinite(handover) && handover - now >= 72 * 60 * 60 * 1000;
}


@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly auth = inject(AuthService);
  private readonly alerts = inject(OrderRentalAlerts);
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/rentals';

  constructor(private http: HttpClient, private products: ProductService) {}

  async getRentalProduct(id: string, demo: boolean): Promise<RentalProduct | null> {
    const product = demo && id === demoProduct.id ? demoProduct : await this.products.getById(id);
    return product?.rental && product.offerType !== 'sale' && product.status === 'published' ? product : null;
  }

  async create(body: object): Promise<RentalRecord> {
    const saved = await firstValueFrom(this.http.post<RentalRecord>(this.url, body));
    this.alerts.rentalRequested(saved);
    return saved;
  }

  async getById(id: string, customerId: string): Promise<RentalRecord | null> {
    try {
      const rental = await firstValueFrom(
        this.http.get<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`),
      );
      return rental.customerId === customerId ? rental : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async cancelByCustomer(id: string, customerId: string): Promise<RentalRecord> {
    const rental = await this.getById(id, customerId);
    if (!rental) throw new Error('Rental not found for your account.');
    if (rental.status === 'cancelled') return rental;
    if (!canCancelRental(rental)) {
      throw new Error('This rental can no longer be cancelled online.');
    }

    const at = new Date().toISOString();
    const update: Partial<RentalRecord> = {
      status: 'cancelled',
      statusHistory: [...rental.statusHistory, { status: 'cancelled', at, byUserId: customerId, note: 'Cancelled by customer' }],
      ...this.refundRental(rental, 'Cancelled by customer', at),
    };
    const saved = await firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, update));
    this.alerts.rentalChanged(rental, saved, true);
    return saved;
  }

  private refundRental(rental: RentalRecord, reason: string, at: string): Partial<RentalRecord> {
    const payment = refundMockPayment(rental.payment, 'rental', rental.id, reason, at);
    if (!payment) return {};

    return {
      payment,
      ...(rental.pricing?.depositStatus === 'held'
        ? { pricing: { ...rental.pricing, depositStatus: 'refunded' } }
        : {}),
    };
  }


  async getByProduct(productId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { productId } }),
      );
      return rentals.filter(rental => rental.productId === productId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }

  async getByCompany(companyId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { companyId } }),
      );
      return rentals.filter(rental => rental.companyId === companyId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async updateCompanyStatus(
    id: string, companyId: string, actorId: string, status: RentalAction, demo: boolean,
    condition?: string, notes?: string, damageCharge = 0,
  ): Promise<RentalRecord> {
    const url = `${this.url}/${encodeURIComponent(id)}`;
    const rental = await firstValueFrom(this.http.get<RentalRecord>(url));
    if (rental.companyId !== companyId) throw new Error('Rental not found for your company.');

    const allowed: Record<RentalAction, string[]> = {
      approved: ['pending'], rejected: ['pending'], delivered: ['approved'], returned: ['delivered', 'overdue'],
    };
    if (!allowed[status].includes(rental.status)) {
      throw new Error('The rental status has changed. Refresh the list and try again.');
    }

    if (status === 'approved') {
      const product = await this.getRentalProduct(rental.productId, demo);
      if (!product || product.companyId !== companyId) throw new Error('Rental stock is unavailable for this product.');
      const others = (await this.getByProduct(rental.productId)).filter(item => item.id !== id);
      const available = availableQuantity(product.stock.forRent, others, rental.period.startDate, rental.period.endDate);
      if (rental.quantity > available) throw new Error(`Only ${available} units are available for this rental.`);
    }

    const now = new Date();
    const update: Partial<RentalRecord> = {
      status,
      statusHistory: [...rental.statusHistory, { status, at: now.toISOString(), byUserId: actorId, note: notes?.trim() ?? '' }],
    };
    if (status === 'rejected') Object.assign(update, this.refundRental(rental, 'Rejected by company', now.toISOString()));
    if (status === 'returned') {
      if (!condition) throw new Error('Select the condition of the returned equipment.');
      if (!Number.isFinite(damageCharge) || damageCharge < 0 ||
          (condition !== 'Damaged' && damageCharge > 0)) {
        throw new Error('Enter a valid damage charge for damaged equipment.');
      }
      const actualReturnDate = returnDateInJordan(now);
      const settlement = calculateReturnSettlement(rental, actualReturnDate, damageCharge);
      const payment = refundMockPayment(
        rental.payment, 'rental', id, 'Deposit returned after equipment return', now.toISOString(), settlement.depositRefund,
      );
      if (payment) update.payment = payment;
      if (rental.pricing && settlement.depositHeld > 0) {
        update.pricing = {
          ...rental.pricing,
          depositStatus: settlement.depositDeducted === 0 ? 'refunded'
            : settlement.depositRefund > 0 ? 'partially_refunded' : 'forfeited',
        };
      }
      update.delivery = {
        ...rental.delivery,
        actualReturnDate,
      };
      update.returnCheck = {
        conditionBefore: rental.returnCheck?.conditionBefore ?? '',
        conditionAfter: condition,
        damageCharge: settlement.damageCharge,
        settlement,
        notes: notes?.trim() ?? '',
      };
    }

    const saved = await firstValueFrom(this.http.put<RentalRecord>(url, update));
    this.alerts.rentalChanged(rental, saved);
    return saved;
  }


  async getByEvent(eventId: string): Promise<RentalRecord[]> {
    const customer = this.auth.user();
    if (!customer || customer.role !== 'customer' || !eventId) return [];
    const customerId = customer.id;

    try {
      const records = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { eventId, customerId } }),
      );
      if (this.auth.user()?.id !== customerId) return [];
      return records.filter(record => record.eventId === eventId && record.customerId === customerId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async getByCustomer(customerId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { customerId } }),
      );
      // MockAPI can match part of an ID.
      return rentals.filter(rental => rental.customerId === customerId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }
}
