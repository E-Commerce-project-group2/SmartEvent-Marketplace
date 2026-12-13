import { Injectable, inject } from '@angular/core';
import { CompanyService } from '../../core/data/company.service';
import { UserService } from '../../core/data/user.service';
import { TransactionReportDataService } from '../../core/services/transaction-report-data.service';
import type { AdminOperationRow } from './admin-operations.component';
import { compareNewest } from './admin-records';

@Injectable({ providedIn: 'root' })
export class AdminTransactionsService {
  private readonly data = inject(TransactionReportDataService);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);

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
}
