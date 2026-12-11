import { Injectable } from '@angular/core';
import { CompanyService } from '../../../core/data/company.service';
import { NotificationService } from '../../../core/data/notification.service';
import type { NotificationType } from '../../../core/data/notification.service';
import type { OrderRecord } from './order.service';
import type { RentalRecord } from '../rentals/rental.service';

interface AlertRecord {
  type: 'order' | 'rental';
  id: string;
  number: string;
  customerId: string;
  companyId: string;
  status: string;
  method: string;
  paymentStatus?: string;
  refundCount: number;
}

@Injectable({ providedIn: 'root' })
export class OrderRentalAlerts {
  constructor(private notifications: NotificationService, private companies: CompanyService) {}

  orderPlaced(order: OrderRecord): void {
    this.created(this.orderRecord(order));
  }

  rentalRequested(rental: RentalRecord): void {
    this.created(this.rentalRecord(rental));
  }

  orderChanged(before: OrderRecord, after: OrderRecord): void {
    this.changed(this.orderRecord(before), this.orderRecord(after));
  }

  rentalChanged(before: RentalRecord, after: RentalRecord, byCustomer = false): void {
    const record = this.rentalRecord(after);
    this.changed(this.rentalRecord(before), record);
    if (byCustomer && before.status !== after.status && after.status === 'cancelled') {
      this.notifySeller(record, 'rental_status', 'Rental cancelled', `The customer cancelled ${record.number}.`);
    }
  }

  rentalEarlyReturnRequested(rental: RentalRecord, pickupAt: string): void {
    this.notifySeller(this.rentalRecord(rental), 'rental_status', 'Early return requested',
      `The customer requested an early pickup for ${rental.rentalNumber} on ${pickupAt.replace('T', ' ')} (Jordan time).`);
  }

  /** O32: both sides learn about a date change the customer confirmed. */
  rentalDatesChanged(before: RentalRecord, after: RentalRecord): void {
    const record = this.rentalRecord(after);
    const text = `${record.number}: dates changed from ${before.period.startDate} – ${before.period.endDate} to ${after.period.startDate} – ${after.period.endDate}.`;
    this.notifyCustomer(record, 'rental_status', 'Rental dates changed', text);
    this.notifySeller(record, 'rental_status', 'Rental dates changed', text);
  }

  private created(record: AlertRecord): void {
    const rental = record.type === 'rental';
    const paid = record.paymentStatus === 'paid';
    const type = rental ? 'rental_request' : 'order_status';
    this.notifyCustomer(
      record, type, paid ? 'Test payment recorded' : rental ? 'Rental requested' : 'Order placed',
      paid ? `Test payment for ${record.number} was recorded.` : `${record.number} was submitted.`,
    );
    this.notifySeller(record, type, rental ? 'New rental request' : 'New order', `${record.number} was submitted.`);
  }

  private changed(before: AlertRecord, after: AlertRecord): void {
    if (before.status === after.status) return;
    const status = after.status === 'delivered' && after.method === 'pickup' ? 'picked up' : after.status;
    const refund = after.paymentStatus !== before.paymentStatus && after.paymentStatus === 'refunded'
      ? ' The test payment was refunded.'
      : after.refundCount > before.refundCount
        ? ' A test refund was recorded.' : '';
    this.notifyCustomer(
      after, after.type === 'rental' ? 'rental_status' : 'order_status',
      after.type === 'rental' ? 'Rental updated' : 'Order updated',
      `${after.number} is now ${status}.${refund}`,
    );
  }

  private notifyCustomer(record: AlertRecord, type: NotificationType, title: string, message: string): void {
    const id = encodeURIComponent(record.id);
    const link = record.type === 'rental' ? `/rentals/order/${id}` : `/cart/orders/${id}`;
    void this.notifications.notifyUser(record.customerId, type, title, message, link,
      { type: record.type, refId: record.id }).catch(() => false);
  }

  private notifySeller(record: AlertRecord, type: NotificationType, title: string, message: string): void {
    const link = record.type === 'rental' ? '/dashboard/company/rentals' : '/dashboard/company/orders';
    void this.companies.getById(record.companyId).then(company =>
      company?.ownerUserId && company.ownerUserId !== record.customerId
        ? this.notifications.notifyUser(company.ownerUserId, type, title, message, link,
          { type: record.type, refId: record.id })
        : false,
    ).catch(() => false);
  }

  private orderRecord(order: OrderRecord): AlertRecord {
    return { type: 'order', id: order.id, number: order.orderNumber, customerId: order.customerId,
      companyId: order.companyId, status: order.status, method: order.delivery.method, paymentStatus: order.payment?.status, refundCount: order.payment?.refunds?.length ?? 0 };
  }

  private rentalRecord(rental: RentalRecord): AlertRecord {
    return { type: 'rental', id: rental.id, number: rental.rentalNumber, customerId: rental.customerId,
      companyId: rental.companyId, status: rental.status, method: rental.delivery.method, paymentStatus: rental.payment?.status, refundCount: rental.payment?.refunds?.length ?? 0 };
  }
}
