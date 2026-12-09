import { Injectable, inject } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import type { OrderRecord } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { UserService } from '../data/user.service';
import type { ReportRental, ReportSale } from './report.service';

@Injectable({ providedIn: 'root' })
export class TransactionReportDataService {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  async adminOrders(): Promise<OrderRecord[]> {
    this.requireAdmin();
    const customers = (await this.users.list()).filter((user) => user.role === 'customer');
    const results = await Promise.all(customers.map((user) => this.orders.getByCustomer(user.id)));
    return results.flat();
  }

  async adminRentals(): Promise<RentalRecord[]> {
    this.requireAdmin();
    const companies = await this.companies.listAll();
    const results = await Promise.all(companies.map((company) => this.rentals.getByCompany(company.id)));
    return results.flat();
  }

  async salesReport(companyId?: string): Promise<ReportSale[]> {
    if (companyId === undefined) return (await this.adminOrders()).map(toSale);
    await this.requireSellerCompany(companyId);
    return this.orders.companySalesReport(companyId);
  }

  async rentalReport(companyId?: string): Promise<ReportRental[]> {
    if (companyId === undefined) return (await this.adminRentals()).map(toRental);
    await this.requireSellerCompany(companyId);
    return (await this.rentals.getByCompany(companyId)).map(toRental);
  }

  private async requireSellerCompany(companyId: string): Promise<void> {
    const user = this.auth.user();
    if (!user || !this.auth.hasRole(['company', 'service_provider'])) {
      throw new Error('Seller access is required to view company transactions.');
    }
    const linkedId = user.companyId ?? (await this.companies.findByOwner(user.id))?.id;
    if (linkedId !== companyId) throw new Error('This company is unavailable for your account.');
  }

  private requireAdmin(): void {
    if (!this.auth.hasRole(['admin'])) throw new Error('Administrator access is required to view all transactions.');
  }
}

// These optional fields are present in the live payments; older records and the owner types may omit them.
type PaymentSnapshot = NonNullable<OrderRecord['payment']> & { paidAt?: string; refunds?: { amount: number }[] };

function paidRevenue(payment: PaymentSnapshot | null | undefined, deposit = 0): number {
  if (!payment || payment.currency !== 'JOD' || !['paid', 'partially_refunded'].includes(payment.status) ||
      !Number.isFinite(payment.amount)) return 0;
  const amount = Math.round(payment.amount * 1000);
  const excludedDeposit = Math.round(Math.max(0, deposit) * 1000);
  const refunds = (payment.refunds ?? []).reduce((total, refund) =>
    Number.isFinite(refund.amount) && refund.amount > 0 ? total + Math.round(refund.amount * 1000) : total, 0);
  // A released deposit can also appear as a refund. Cap revenue at both net cash and the deposit-free amount.
  return Math.max(0, amount - Math.max(excludedDeposit, refunds)) / 1000;
}

function toSale(order: OrderRecord): ReportSale {
  const payment: PaymentSnapshot | null | undefined = order.payment;
  const cancelled = order.status === 'cancelled';
  const revenue = cancelled ? 0 : paidRevenue(payment);
  return {
    month: revenue > 0 ? (payment?.paidAt ?? order.createdAt ?? '').slice(0, 7) : '',
    revenue,
    items: (order.items ?? []).map((item) => ({
      productId: item.productId ?? '',
      name: item.nameSnapshot,
      revenue: revenue > 0 ? item.lineTotal : 0,
      requestedQuantity: cancelled ? 0 : item.quantity,
    })),
  };
}

function toRental(rental: RentalRecord): ReportRental {
  const payment: PaymentSnapshot | undefined = rental.payment;
  const pricing: (NonNullable<RentalRecord['pricing']> & { deposit?: number }) | undefined = rental.pricing;
  const fulfilled = ['approved', 'delivered', 'overdue', 'returned', 'completed'].includes(rental.status);
  const deposit = typeof pricing?.deposit === 'number' && Number.isFinite(pricing.deposit) ? pricing.deposit : 0;
  const revenue = fulfilled ? paidRevenue(payment, deposit) : 0;
  const outstanding = ['delivered', 'overdue'].includes(rental.status) && !rental.delivery?.actualReturnDate;
  return {
    month: revenue > 0 ? (payment?.paidAt ?? rental.statusHistory?.[0]?.at ?? '').slice(0, 7) : '',
    revenue,
    currentlyRentedQuantity: outstanding ? rental.quantity : 0,
    requestedItems: ['cancelled', 'rejected'].includes(rental.status) ? [] : [{
      productId: rental.productId,
      name: rental.productSnapshot.name,
      requestedQuantity: rental.quantity,
    }],
  };
}
