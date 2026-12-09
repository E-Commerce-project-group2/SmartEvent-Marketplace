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
