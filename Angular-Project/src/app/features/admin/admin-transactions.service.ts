import { Injectable, inject } from '@angular/core';
import { CompanyService } from '../../core/data/company.service';
import { UserService } from '../../core/data/user.service';
import { DeliveryCycleService } from '../../core/integration/delivery-cycle.service';
import { shipmentTrackingSteps } from '../../core/services/tracking-steps';
import type { TrackingStep } from '../../core/services/tracking-steps';
import { TransactionReportDataService } from '../../core/services/transaction-report-data.service';
import { listShipmentsForBooking, listShipmentsForOrder, listShipmentsForRental } from '../../members/dana/delivery/delivery-rules';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import type { AdminOperationRow } from './admin-operations.component';
import { compareNewest } from './admin-records';

export interface AdminShipmentTracking {
  shipment: DeliveryShipment;
  steps: TrackingStep[];
}

const linkedShipments = {
  order: listShipmentsForOrder,
  rental: listShipmentsForRental,
  booking: listShipmentsForBooking,
};
export type AdminShipmentSource = keyof typeof linkedShipments;

@Injectable({ providedIn: 'root' })
export class AdminTransactionsService {
  private readonly data = inject(TransactionReportDataService);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  private readonly delivery = inject(DeliveryCycleService);

  async list(kind?: 'order' | 'rental'): Promise<AdminOperationRow[]> {
    const [orders, rentals, users, companies] = await Promise.all([
      kind === 'rental' ? Promise.resolve([]) : this.data.adminOrders(),
      kind === 'order' ? Promise.resolve([]) : this.data.adminRentals(),
      this.users.list().catch(() => []),
      this.companies.listAll().catch(() => []),
    ]);
    const userNames = new Map(users.map((user) => [user.id, user.name]));
    const companyNames = new Map(companies.map((company) => [company.id, company.name]));
    const rows: AdminOperationRow[] = [
      ...orders.map((order) => ({
        id: order.id,
        checkoutId: order.checkoutId,
        eventId: order.eventId,
        label: order.orderNumber || order.id,
        kind: 'order',
        status: order.status,
        companyId: String(order.companyId),
        company: companyNames.get(order.companyId) ?? order.companyId,
        customer: userNames.get(order.customerId) ?? order.customerId,
        date: order.createdAt,
        createdAt: order.createdAt,
        deliveryDate: order.delivery?.expectedDate ?? undefined,
        quantity: (order.items ?? []).reduce((sum, item) => sum + item.quantity, 0),
        total: order.pricing?.currency === 'JOD' ? order.pricing.total : undefined,
        paymentStatus: order.payment?.status,
        location: order.delivery?.address?.city,
      })),
      ...rentals.map((rental) => ({
        id: rental.id,
        checkoutId: rental.checkoutId,
        eventId: rental.eventId,
        label: rental.rentalNumber || rental.id,
        kind: 'rental',
        status: rental.status,
        companyId: String(rental.companyId),
        company: companyNames.get(rental.companyId) ?? rental.companyId,
        customer: userNames.get(rental.customerId) ?? rental.customerId,
        date: rental.period?.startDate,
        createdAt: rental.createdAt,
        endDate: rental.period?.endDate,
        deliveryDate: rental.delivery?.deliveryDate ?? undefined,
        returnDate: rental.delivery?.returnDate ?? undefined,
        quantity: rental.quantity,
        total: rental.pricing?.currency === 'JOD' ? rental.pricing.total : undefined,
        paymentStatus: rental.payment?.status,
        checkoutChange: (rental.modifications ?? []).reduce((sum, m) => sum + (Number.isFinite(m.difference) ? m.difference : 0), 0),
        location: rental.delivery?.address?.city,
        notes: rental.returnCheck?.notes,
      })),
    ];
    return rows.sort((a, b) => compareNewest(a.createdAt, b.createdAt));
  }

  async tracking(kind: AdminShipmentSource, id: string, companyId: string): Promise<AdminShipmentTracking[]> {
    const { shipments } = await this.delivery.allForAdmin();
    return linkedShipments[kind](shipments, String(id))
      .filter(({ supplierCompanyId, legType }) => String(supplierCompanyId) === companyId && (kind !== 'order' || legType === 'delivery'))
      .sort((a, b) => a.legType.localeCompare(b.legType) || compareNewest(a.createdAt, b.createdAt))
      .map((shipment) => {
        const steps = shipmentTrackingSteps(shipment);
        return {
          shipment,
          steps: shipment.legType === 'return' ? steps.map((step) => ({ ...step, description: undefined })) : steps,
        };
      });
  }
}
