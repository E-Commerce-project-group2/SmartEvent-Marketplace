import { Injectable, inject } from '@angular/core';
import { defer } from 'rxjs';
import { CompanyService } from '../../../../core/data/company.service';
import { BookingService } from '../../../../core/services/booking.service';
import { OrderService } from '../../cart/order.service';
import { RentalService } from '../../rentals/rental.service';
import { paidAmount } from '../../../../core/integration/event-budget-ledger';
import type { PaymentLike } from '../../../../core/integration/event-budget-ledger';
import { isValidEventDate } from '../event.helpers';
import type { EventLinks, EventLinksSource } from './event-links';

@Injectable()
export class EventLinksService implements EventLinksSource {
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);
  private readonly companies = inject(CompanyService);

  getByEvent(eventId: string) {
    return defer(() => this.loadLinks(eventId));
  }

  private async loadLinks(eventId: string): Promise<EventLinks> {
    const [orders, rentals, bookings] = await Promise.all([
      this.orders.getByEvent(eventId),
      this.rentals.getByEvent(eventId),
      this.bookings.getByEvent(eventId),
    ]);

    const companyIds = new Set([...orders, ...rentals, ...bookings].map(record => record.companyId).filter(Boolean));
    const suppliers = new Map<string, { id: string; name: string }>();
    await Promise.all(Array.from(companyIds, async id => {
      const company = await this.companies.findBySlugOrId(id).catch(() => null);
      suppliers.set(id, { id, name: company?.name ?? 'Company #' + id });
    }));

    return {
      orders: orders.map(order => ({
        id: order.id,
        name: order.orderNumber,
        status: order.status,
        items: (order.items ?? [])
          .filter(item => item.nameSnapshot?.trim() && Number.isInteger(item.quantity) && item.quantity > 0)
          .map(item => ({ name: item.nameSnapshot, quantity: item.quantity })),
        spendJod: this.paidAmount(order.payment),
        delivery: order.delivery?.method ? {
          method: order.delivery.method,
          scheduledOn: this.deliveryDay(order.delivery.expectedDate),
          completedOn: this.deliveryDay(order.delivery.deliveredAt),
        } : undefined,
        supplier: suppliers.get(order.companyId),
      })),
      rentals: rentals.map(rental => ({
        id: rental.id,
        name: rental.productSnapshot?.name || rental.rentalNumber,
        status: rental.status,
        quantity: Number.isInteger(rental.quantity) && rental.quantity > 0 ? rental.quantity : undefined,
        spendJod: !rental.payment && (rental.status === 'pending' || rental.status === 'approved')
          ? 0
          : this.paidAmount(rental.payment),
        delivery: rental.delivery?.method ? {
          method: rental.delivery.method,
          scheduledOn: this.deliveryDay(rental.delivery.deliveryDate),
          returnOn: this.deliveryDay(rental.delivery.returnDate),
          returnedOn: this.deliveryDay(rental.delivery.actualReturnDate),
        } : undefined,
        supplier: suppliers.get(rental.companyId),
      })),
      bookings: bookings.map(booking => ({
        id: booking.id,
        name: booking.serviceSnapshot?.name || booking.bookingNumber,
        status: booking.status,
        scheduledOn: this.deliveryDay(booking.schedule?.date),
        spendJod: ['confirmed', 'completed'].includes(booking.status)
          ? (booking.pricing?.currency === 'JOD' ? booking.pricing.total : undefined)
          : 0,
        supplier: suppliers.get(booking.companyId),
        venueAddress: booking.serviceType === 'venue' && ['confirmed', 'completed'].includes(booking.status)
          ? booking.location?.address
          : undefined,
      })),
    };
  }

  private deliveryDay(value?: string | null): string | undefined {
    if (typeof value !== 'string') return undefined;
    const day = value.split('T')[0];
    return isValidEventDate(day) ? day + 'T00:00:00Z' : undefined;
  }

  private paidAmount(payment: PaymentLike | null | undefined): number | undefined {
    return paidAmount(payment);
  }

}
