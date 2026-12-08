import { Injectable, inject } from '@angular/core';
import { LocalDbService } from './local-db.service';
import type { Booking, EventPlan, Order, Rental, Review } from './models';

/** User-generated data (orders, rentals, bookings, events, reviews) stored locally per uid. */
@Injectable({ providedIn: 'root' })
export class ActivityRepository {
  protected readonly db = inject(LocalDbService);

  orders(uid: string): Promise<Order[]> { return this.db.list<Order>('orders', uid); }
  rentals(uid: string): Promise<Rental[]> { return this.db.list<Rental>('rentals', uid); }
  bookings(uid: string): Promise<Booking[]> { return this.db.list<Booking>('bookings', uid); }
  events(uid: string): Promise<EventPlan[]> { return this.db.list<EventPlan>('events', uid); }
  reviews(uid: string): Promise<Review[]> { return this.db.list<Review>('reviews', uid); }
}
