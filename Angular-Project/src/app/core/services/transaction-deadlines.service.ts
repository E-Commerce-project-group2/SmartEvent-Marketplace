import { Injectable, inject } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import type { OrderRecord } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import type { DeadlineFeed, DeadlineReminder } from './notification-reminder.service';

@Injectable({ providedIn: 'root' })
export class TransactionDeadlinesService {
  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  async listFor(userId: string): Promise<DeadlineFeed> {
    const user = this.auth.user();
    if (!user || user.id !== userId) return { reminders: [], incomplete: false };
    if (this.auth.hasRole(['company']) && user.companyId) {
      return this.collect(
        this.orders.getByCompany(user.companyId), this.rentals.getByCompany(user.companyId),
        () => '/dashboard/company/orders', () => '/dashboard/company/rentals',
      );
    }
    if (!this.auth.hasRole(['customer'])) return { reminders: [], incomplete: false };

    return this.collect(
      this.orders.getByCustomer(userId), this.rentals.getByCustomer(userId),
      (id) => `/cart/orders/${encodeURIComponent(id)}`, (id) => `/rentals/order/${encodeURIComponent(id)}`,
    );
  }

  private async collect(
    orders: Promise<OrderRecord[]>, rentals: Promise<RentalRecord[]>,
    orderLink: (id: string) => string, rentalLink: (id: string) => string,
  ): Promise<DeadlineFeed> {
    const [orderResult, rentalResult] = await Promise.allSettled([orders, rentals]);
    return {
      incomplete: orderResult.status === 'rejected' || rentalResult.status === 'rejected',
      reminders: [
        ...(orderResult.status === 'fulfilled' ? orderResult.value.flatMap((order) => orderDeadlines(order, orderLink(order.id))) : []),
        ...(rentalResult.status === 'fulfilled' ? rentalResult.value.flatMap((rental) => rentalDeadlines(rental, rentalLink(rental.id))) : []),
      ],
    };
  }
}

function orderDeadlines(order: OrderRecord, link: string): DeadlineReminder[] {
  const date = order.delivery?.expectedDate;
  if (!date || order.delivery.deliveredAt || !['placed', 'confirmed', 'shipped'].includes(order.status)) return [];
  return [{
    type: 'delivery_due',
    date: date.slice(0, 10),
    label: `Delivery for order ${order.orderNumber || order.id}`,
    link,
    relatedRef: { type: 'order', refId: order.id },
  }];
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
