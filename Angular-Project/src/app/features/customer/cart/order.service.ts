import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  companyId: string;
  createdAt: string;
  status: string;
  items: { nameSnapshot: string; quantity: number; unitPrice: number; lineTotal: number }[];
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
  statusHistory: { status: string; at: string; note?: string }[];
}

@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/orders';

  constructor(private http: HttpClient) {}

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
