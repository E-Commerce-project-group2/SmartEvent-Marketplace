import { Injectable, inject } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import type { DeadlineReminder } from './notification-reminder.service';

@Injectable({ providedIn: 'root' })
export class TransactionDeadlinesService {
  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  async listFor(userId: string): Promise<DeadlineReminder[]> {
    const user = this.auth.user();
    if (!user || user.id !== userId) return [];
    if (this.auth.hasRole(['company']) && user.companyId) {
      return (await this.rentals.getByCompany(user.companyId)).flatMap((rental) => rentalDeadlines(rental, '/dashboard/company/rentals'));
    }
    if (!this.auth.hasRole(['customer'])) return [];

    const [orders, rentals] = await Promise.all([
      this.orders.getByCustomer(userId), this.rentals.getByCustomer(userId),
    ]);
    const deliveries = orders.filter((order) => ['placed', 'confirmed', 'shipped'].includes(order.status) &&
      order.delivery?.expectedDate && !order.delivery.deliveredAt).map((order): DeadlineReminder => ({
      type: 'delivery_due',
      date: order.delivery.expectedDate?.slice(0, 10) ?? '',
      label: `Delivery for order ${order.orderNumber || order.id}`,
      link: `/cart/orders/${encodeURIComponent(order.id)}`,
      relatedRef: { type: 'order', refId: order.id },
    }));
    return [...deliveries, ...rentals.flatMap((rental) => rentalDeadlines(rental, `/rentals/order/${encodeURIComponent(rental.id)}`))];
  }
}

function rentalDeadlines(rental: RentalRecord, link: string): DeadlineReminder[] {
  const relatedRef = { type: 'rental' as const, refId: rental.id };
  const name = rental.rentalNumber || rental.id;
  const delivery = rental.delivery?.deliveryDate;
  const returnDate = rental.delivery?.returnDate;
  if (rental.status === 'approved' && delivery) {
    return [{ type: 'delivery_due', date: delivery.slice(0, 10), label: `Handover for rental ${name}`, link, relatedRef }];
  }
  if (['delivered', 'overdue'].includes(rental.status) && returnDate && !rental.delivery.actualReturnDate) {
    return [{ type: 'return_due', date: returnDate.slice(0, 10), label: `Return for rental ${name}`, link, relatedRef }];
  }
  return [];
}
