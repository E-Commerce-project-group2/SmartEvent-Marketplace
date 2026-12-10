import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';

export interface MasterOrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  checkoutId: string;
  status: string;
  /** Decision 10 / 29: payments reconciled to this checkout after it was confirmed (e.g. a service booking paid later). */
  allocations?: { type: 'order' | 'rental' | 'booking'; id: string; amount: number; transactionRef: string; at: string }[];
  totals?: {
    currency: string;
    subtotal: number;
    discount: number;
    deliveryFees: number;
    deposit: number;
    total: number;
  };
}

@Injectable({ providedIn: 'root' })
export class MasterOrderService {
  private readonly url = 'https://6b1945d8024dcaf4a4c20a42.mockapi.io/masterOrders';

  constructor(private http: HttpClient, private auth: AuthService) {}

  async saveConfirmed(order: Omit<MasterOrderRecord, 'id'> & { createdAt: string; confirmedAt: string }): Promise<void> {
    if (this.auth.user()?.id !== order.customerId) throw new Error('Sign in again to finish checkout.');
    const existing = await this.getByCheckoutId(order.checkoutId, order.customerId);
    if (existing) return;
    if (this.auth.user()?.id !== order.customerId) throw new Error('Sign in again to finish checkout.');
    await firstValueFrom(this.http.post<MasterOrderRecord>(this.url, order));
  }

  /**
   * Decision 10: adds a paid booking to the master order of its checkout, or creates the master order when the booking was not
   * part of an equipment checkout. A repeated call with the same booking changes nothing.
   */
  async addAllocation(checkoutId: string, customerId: string, allocation: NonNullable<MasterOrderRecord['allocations']>[number], rentalTotals?: NonNullable<MasterOrderRecord['totals']>): Promise<void> {
    if (this.auth.user()?.id !== customerId) throw new Error('Sign in again to finish the payment.');
    const existing = await this.getByCheckoutId(checkoutId, customerId);
    if (existing) {
      const allocations = existing.allocations ?? [];
      if (allocations.some(a => a.type === allocation.type && a.id === allocation.id)) return;
      // The master totals cover everything paid under this checkoutId, so the later payment is added to them (admin reconciliation).
      const fils = (n: number) => Math.round(n * 1000);
      const totals = existing.totals && existing.totals.currency === 'JOD'
        ? {
          ...existing.totals,
          subtotal: (fils(existing.totals.subtotal) + fils(rentalTotals?.subtotal ?? allocation.amount)) / 1000,
          deliveryFees: (fils(existing.totals.deliveryFees) + fils(rentalTotals?.deliveryFees ?? 0)) / 1000,
          deposit: (fils(existing.totals.deposit) + fils(rentalTotals?.deposit ?? 0)) / 1000,
          total: (fils(existing.totals.total) + fils(rentalTotals?.total ?? allocation.amount)) / 1000,
        }
        : existing.totals;
      await firstValueFrom(this.http.put<MasterOrderRecord>(`${this.url}/${encodeURIComponent(existing.id)}`, { allocations: [...allocations, allocation], totals }));
      return;
    }
    await firstValueFrom(this.http.post<MasterOrderRecord>(this.url, {
      orderNumber: 'MO-' + checkoutId.slice(-8).toUpperCase(), checkoutId, customerId, status: 'confirmed',
      createdAt: allocation.at, confirmedAt: allocation.at,
      totals: rentalTotals ?? { currency: 'JOD', subtotal: allocation.amount, discount: 0, deliveryFees: 0, deposit: 0, total: allocation.amount },
      allocations: [allocation],
    }));
  }

  /** Administrator read by checkoutId (all customers). A 404 is "no such order", any other failure is an error, never an empty success. */
  async getByCheckoutIdForAdmin(checkoutId: string): Promise<MasterOrderRecord | null> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can read any master order.');
    if (!checkoutId.trim()) return null;
    let records: MasterOrderRecord[];
    try {
      records = await firstValueFrom(this.http.get<MasterOrderRecord[]>(this.url, { params: { checkoutId } }));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
    const matches = records.filter(record => record.checkoutId === checkoutId);
    if (matches.length > 1) throw new Error('More than one master order matches this checkout.');
    return matches[0] ?? null;
  }

  async getByCheckoutId(checkoutId: string, customerId: string): Promise<MasterOrderRecord | null> {
    const currentCustomerId = this.auth.user()?.id;
    if (!checkoutId || !customerId || currentCustomerId !== customerId) return null;

    let records: MasterOrderRecord[];
    try {
      records = await firstValueFrom(
        this.http.get<MasterOrderRecord[]>(this.url, { params: { checkoutId, customerId } }),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }

    if (this.auth.user()?.id !== customerId) return null;

    // Confirm exact IDs even when MockAPI returns broader query matches.
    const matches = records.filter(record =>
      record.checkoutId === checkoutId && String(record.customerId) === customerId,
    );
    if (matches.length > 1) {
      throw new Error('More than one master order matches this checkout.');
    }
    return matches[0] ?? null;
  }
}
