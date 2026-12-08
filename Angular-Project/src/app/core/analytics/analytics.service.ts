import { Injectable } from '@angular/core';
import type { Order, Rental } from '../data/models';

export interface RevenuePoint { period: string; sales: number; rentals: number }

/** Aggregations for reports (company/admin). Heavy work can move to a Web Worker later. */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  revenueByPeriod(_orders: Order[], _rentals: Rental[]): RevenuePoint[] {
    throw new Error('AnalyticsService.revenueByPeriod: not implemented');
  }
}
