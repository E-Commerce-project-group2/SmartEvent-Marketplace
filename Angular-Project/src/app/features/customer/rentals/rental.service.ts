import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface RentalRecord {
  id: string;
  rentalNumber: string;
  customerId: string;
  productId: string;
  companyId: string;
  payment?: {
    amount: number;
    currency: string;
    method: string;
    status: string;
    transactionRef: string;
  };
  productSnapshot: { name: string };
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
  statusHistory: { status: string; at: string; note?: string }[];
}

@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/rentals';

  constructor(private http: HttpClient) {}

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
