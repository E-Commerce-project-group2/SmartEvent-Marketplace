import { Injectable, inject } from '@angular/core';
import { defer } from 'rxjs';
import { CompanyService } from '../../../../core/data/company.service';
import { BookingService } from '../../../../core/services/booking.service';
import { OrderService } from '../../cart/order.service';
import { RentalService } from '../../rentals/rental.service';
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
        spendJod: this.paidAmount(order.payment),
        supplier: suppliers.get(order.companyId),
      })),
      rentals: rentals.map(rental => ({
        id: rental.id,
        name: rental.productSnapshot?.name || rental.rentalNumber,
        status: rental.status,
        spendJod: this.paidAmount(rental.payment),
        supplier: suppliers.get(rental.companyId),
      })),
      bookings: bookings.map(booking => ({
        id: booking.id,
        name: booking.serviceSnapshot?.name || booking.bookingNumber,
        status: booking.status,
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

  private paidAmount(payment: {
    status: string;
    currency: string;
    amount: number;
    refunds?: { amount: number }[];
  } | null | undefined): number | undefined {
    if (!payment) return undefined;
    if (payment.status === 'refunded') return 0;
    if (!['paid', 'partially_refunded'].includes(payment.status)) return 0;
    if (payment.currency !== 'JOD' || !Number.isFinite(payment.amount)) return undefined;
    const refunded = (payment.refunds ?? []).reduce((total, refund) => total + refund.amount, 0);
    return Math.max(0, payment.amount - refunded);
  }
}
