import { conditionLabel, normalizeCondition } from '../../../core/services/condition';
import { DATE_CHANGE_REASON, EARLY_RETURN_REASON, checkDateChange, earlyReturnRefund } from '../../../core/integration/rental-lifecycle';
import type { DateChangeCheck, EarlyReturnResult, RentalTermsSnapshot } from '../../../core/integration/rental-lifecycle';
import { periodError } from '../../../core/services/availability-periods';
import type { AvailabilityPeriods } from '../../../core/models/product.model';
import { addDays, bufferOfProduct } from '../../../core/integration/equipment-calendar';
import { agreementText, signatureMatches } from '../../../core/integration/e-signature/rental-agreement';
import { handoffConfirmedBy } from '../../../members/dana/delivery/delivery-rules';
import type { DeliveryShipment } from '../../../members/dana/delivery/delivery-rules';
import type { RentalAgreementSignature } from '../../../core/integration/e-signature/rental-agreement';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
import { ProductService } from '../../../core/services/product.service';
import { availableQuantity } from './rental-estimate';
import { refundMockPayment } from '../cart/mock-refund';
import type { MockRefund } from '../cart/mock-refund';
import { deliveredShipment, OrderShipmentService, withDeliveryGovernorate } from '../cart/order-shipment.service';
import { OrderRentalAlerts } from '../cart/order-rental-alerts';
import { calculateReturnSettlement, returnDateInJordan } from './rental-return-settlement';
import type { ReturnSettlement } from './rental-return-settlement';
import type { RentalTerms } from './rental-estimate';

export interface RentalProduct {
  id: string;
  name: string;
  companyId: string;
  offerType: string;
  status: string;
  stock: { forRent: number };
  rental: RentalTerms | null;
  /** Decision 28: rental window, blocked (maintenance) periods and preparation buffer, as on the catalog product. */
  availability?: AvailabilityPeriods | null;
}

const demoProduct: RentalProduct = {
  id: '5',
  name: 'Chiavari Gold Chair',
  companyId: '1',
  offerType: 'both',
  status: 'published',
  stock: { forRent: 200 },
  rental: {
    dailyPrice: 2,
    weeklyPrice: 11,
    minDays: 1,
    maxDays: 30,
    deliveryFee: 5,
    lateFeePerDay: 4,
    deposit: 30,
    terms: [
      'Chairs must be returned clean and stacked.',
      'Damaged or missing chairs are charged at the sale price.',
      'Deposit is refunded within 3 days of a clean return.',
    ],
  },
};

export type RentalAction = 'approved' | 'rejected' | 'delivered' | 'returned';

export interface RentalRecord {
  id: string;
  rentalNumber: string;
  checkoutId?: string;
  rfqId?: string;
  acceptedQuoteId?: string;
  eventId?: string | null;
  customerId: string;
  productId: string;
  companyId: string;
  payment?: {
    amount: number;
    currency: string;
    method: string;
    status: string;
    transactionRef: string;
    provider?: string;
    refunds?: MockRefund[];
  };
  productSnapshot: { name: string };
  pricing?: { total: number; currency: string; depositStatus?: string | null; deposit?: number; lateFeePerDay?: number;
    subtotal?: number; unitPricePerDay?: number; deliveryFee?: number;
    /** Decision 7: the supplier terms the customer accepted at checkout (core/integration/rental-lifecycle.ts). Absent on older rentals. */
    terms?: RentalTermsSnapshot | null };
  quantity: number;
  period: { startDate: string; endDate: string };
  delivery: {
    method: string;
    deliveryDate: string | null;
    returnDate: string | null;
    actualReturnDate?: string | null;
    address?: { line1: string; city: string; governorate?: string | null } | null;
  };
  status: string;
  /** When the request was sent. A pending request holds stock for PENDING_HOLD_DAYS after it (decision 23, revised). */
  createdAt?: string;
  returnCheck?: { conditionBefore: string; conditionAfter: string; damageCharge: number; notes: string; settlement?: ReturnSettlement; earlyReturn?: EarlyReturnResult };
  /** O32: date changes confirmed by the customer, oldest first (the contract history). */
  modifications?: { at: string; byUserId: string; from: { startDate: string; endDate: string }; to: { startDate: string; endDate: string }; difference: number }[];
  statusHistory: { status: string; at: string; byUserId?: string; note?: string }[];
  /** Customer's typed-name signature of the rental agreement (core/integration/e-signature). Absent = not signed. */
  agreement?: RentalAgreementSignature | null;
  earlyReturnRequest?: { pickupAt: string; requestedAt: string } | null;
}

export function earlyReturnWindow(rental: RentalRecord, now = Date.now()): { min: string; max: string } | null {
  const start = rental.period.startDate.slice(0, 10);
  const end = rental.period.endDate.slice(0, 10);
  const returnDay = (rental.delivery.returnDate ?? end).slice(0, 10);
  const cutoff = end < returnDay ? end : returnDay;
  if (![start, cutoff].every(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)))) return null;
  const nextMinute = Math.ceil((now + 1) / 60_000) * 60_000;
  const jordanTime = new Date(nextMinute + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const min = jordanTime > start + 'T00:00' ? jordanTime : start + 'T00:00';
  const max = addDays(cutoff, -1) + 'T23:59';
  return min <= max ? { min, max } : null;
}

export function canCancelRental(rental: RentalRecord): boolean {
  return rental.status === 'pending' && !rental.delivery?.actualReturnDate;
}

export function rentalApprovalDeadline(rental: RentalRecord): number | null {
  if (rental.status !== 'approved' || rental.payment || rental.delivery?.actualReturnDate) return null;
  const approval = rental.statusHistory?.find(entry => entry.status === 'approved');
  const approvedAt = Date.parse(approval?.at ?? '');
  return Number.isFinite(approvedAt) ? approvedAt + 24 * 60 * 60 * 1000 : null;
}

const EXPIRY_NOTE = 'Automatically cancelled because the 24-hour signing and payment deadline expired.';

function rentalHasExpired(rental: RentalRecord, now = Date.now()): boolean {
  const deadline = rentalApprovalDeadline(rental);
  return deadline !== null && deadline <= now;
}


@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);
  private readonly alerts = inject(OrderRentalAlerts);
  private readonly url = 'https://6b150741aa93651fbc3617a0.mockapi.io/api/v1/my-store/rentals';

  constructor(private http: HttpClient, private products: ProductService) {}

  async getRentalProduct(id: string, demo: boolean): Promise<RentalProduct | null> {
    const product = demo && id === demoProduct.id ? demoProduct : await this.products.getById(id);
    return product?.rental && product.offerType !== 'sale' && product.status === 'published' ? product : null;
  }

  async create(body: object): Promise<RentalRecord> {
    // Only the signed-in customer places a transaction for themself (company, provider and admin accounts cannot buy). Client-side check only.
    const user = this.auth.user();
    if (!user || user.role !== 'customer' || String(user.id) !== String((body as { customerId?: unknown }).customerId ?? '')) {
      throw new Error('Only the signed-in customer can do this.');
    }
    const saved = await firstValueFrom(this.http.post<RentalRecord>(this.url, body));
    this.alerts.rentalRequested(saved);
    return saved;
  }

  async getById(id: string, customerId: string): Promise<RentalRecord | null> {
    try {
      const rental = await firstValueFrom(
        this.http.get<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`),
      );
      return rental.customerId === customerId ? this.expireRental(rental) : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  private async expireRental(rental: RentalRecord): Promise<RentalRecord> {
    if (!rentalHasExpired(rental)) return rental;
    const user = this.auth.user();
    const ownsRental = user?.role === 'customer' && String(user.id) === rental.customerId;
    const suppliesRental = user?.role === 'company' && String(user.companyId) === rental.companyId;
    if (!ownsRental && !suppliesRental) return { ...rental, status: 'cancelled' };

    const url = `${this.url}/${encodeURIComponent(rental.id)}`;
    const fresh = await firstValueFrom(this.http.get<RentalRecord>(url));
    if (fresh.customerId !== rental.customerId || fresh.companyId !== rental.companyId || !rentalHasExpired(fresh)) return fresh;
    const at = new Date().toISOString();
    return firstValueFrom(this.http.put<RentalRecord>(url, {
      status: 'cancelled',
      statusHistory: [...fresh.statusHistory, { status: 'cancelled', at, note: EXPIRY_NOTE }],
    }));
  }

  async requestEarlyReturn(id: string, pickupAt: string): Promise<RentalRecord> {
    const user = this.auth.user();
    if (user?.role !== 'customer') throw new Error('Sign in to request an early return.');
    const rental = await this.getById(id, String(user.id));
    if (!rental || rental.status !== 'delivered' || rental.delivery.actualReturnDate || rental.earlyReturnRequest) {
      throw new Error('This rental is not eligible for an early return request.');
    }
    const window = earlyReturnWindow(rental);
    const requestedTime = Date.parse(pickupAt + ':00+03:00');
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(pickupAt) ||
        !window || !Number.isFinite(requestedTime) || pickupAt < window.min || pickupAt > window.max ||
        returnDateInJordan(new Date(requestedTime)) !== pickupAt.slice(0, 10)) {
      throw new Error('Choose a future pickup time within the rental period and before the scheduled return day.');
    }
    const earlyReturnRequest = { pickupAt, requestedAt: new Date().toISOString() };
    const saved = await firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, { earlyReturnRequest }));
    if (saved.earlyReturnRequest?.pickupAt !== pickupAt) throw new Error('The early return request could not be saved.');
    this.alerts.rentalEarlyReturnRequested(saved, pickupAt);
    return saved;
  }

  async cancelByCustomer(id: string, customerId: string): Promise<RentalRecord> {
    const rental = await this.getById(id, customerId);
    if (!rental) throw new Error('Rental not found for your account.');
    if (rental.status === 'cancelled') return rental;
    if (!canCancelRental(rental)) {
      throw new Error('This rental can no longer be cancelled online.');
    }

    const at = new Date().toISOString();
    const update: Partial<RentalRecord> = {
      status: 'cancelled',
      statusHistory: [...rental.statusHistory, { status: 'cancelled', at, byUserId: customerId, note: 'Cancelled by customer' }],
      ...this.refundRental(rental, 'Cancelled by customer', at),
    };
    const saved = await firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, update));
    this.alerts.rentalChanged(rental, saved, true);
    return saved;
  }

  /** Stores the customer's signature on their own rental. Re-reads first; never overwrites an existing signature. */
  async signAgreement(id: string, customerId: string, signature: RentalAgreementSignature): Promise<RentalRecord> {
    const rental = await this.getById(id, customerId);
    if (!rental) throw new Error('Rental not found for your account.');
    if (rental.status !== 'approved') throw new Error('The rental must be approved and within its payment deadline before signing.');
    if (rental.agreement) throw new Error('This agreement is already signed.');
    if (signature.signedByUserId !== customerId) throw new Error('Only the customer of this rental can sign it.');
    const saved = await firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, { agreement: signature }));
    if (saved.agreement?.textDigest !== signature.textDigest) throw new Error('The signature was not saved. Refresh and try again.');
    return saved;
  }

  private refundRental(rental: RentalRecord, reason: string, at: string): Partial<RentalRecord> {
    const payment = refundMockPayment(rental.payment, 'rental', rental.id, reason, at);
    if (!payment) return {};

    return {
      payment,
      ...(rental.pricing?.depositStatus === 'held'
        ? { pricing: { ...rental.pricing, depositStatus: 'refunded' } }
        : {}),
    };
  }


  async getByProduct(productId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { productId } }),
      );
      return rentals.filter(rental => rental.productId === productId && !rentalHasExpired(rental));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }

  async getByCompany(companyId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { companyId } }),
      );
      const owned = rentals.filter(rental => rental.companyId === companyId);
      return (await Promise.all(owned.map(rental => this.expireRental(rental)))).map(withDeliveryGovernorate);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  /**
   * PAY-02: every check that must pass before a rental can be paid. The payment page runs it before PayPal takes any money,
   * and payApprovedRental runs it again when the payment is saved. A rental that is already paid is returned as it is.
   */
  async payableRental(id: string, customerId: string): Promise<RentalRecord> {
    const customer = this.auth.user();
    if (customer?.role !== 'customer' || customer.id !== customerId) throw new Error('Sign in to pay for your rental.');
    const rental = await this.getById(id, customerId);
    if (!rental || rental.status !== 'approved' || !rental.pricing) throw new Error('This rental is not awaiting payment.');
    if (rental.payment?.status === 'paid') return rental;
    const signature = rental.agreement;
    if (!signature || signature.signedByUserId !== customerId || !signature.consent) {
      throw new Error('Sign the rental agreement before paying.');
    }
    if (signature.supplierName && !(await signatureMatches(signature, agreementText(rental, signature.supplierName, signature.signedName, signature.version)))) {
      throw new Error('The rental terms changed after signing. Contact the supplier before paying.');
    }
    if (rental.payment || rental.period.startDate < returnDateInJordan()) throw new Error('This rental can no longer be paid.');
    const { pricing } = rental;
    if (pricing.currency !== 'JOD' || !Number.isFinite(pricing.total) || pricing.total < 0) throw new Error('The rental total is invalid.');
    return rental;
  }

  /** Saves the payment of an approved rental. transactionRef is the PayPal reference; without one a mock reference is used. */
  async payApprovedRental(id: string, customerId: string, method: string, transactionRef?: string): Promise<RentalRecord> {
    const rental = await this.payableRental(id, customerId);
    if (rental.payment?.status === 'paid') return rental;
    const pricing = rental.pricing!; // checked in payableRental
    const at = new Date().toISOString();
    return firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, {
      payment: { provider: 'mock', method, status: 'paid', amount: pricing.total, currency: pricing.currency,
        transactionRef: transactionRef ?? `MOCK-RENTAL-${id}`, paidAt: at, refunds: [] },
      pricing: { ...pricing, depositStatus: (pricing.deposit ?? 0) > 0 ? 'held' : null },
    }));
  }

  async syncCarrierDelivery(shipment: DeliveryShipment): Promise<void> {
    const actor = this.auth.user();
    if (!actor) return;
    const isCarrier = actor.role === 'service_provider' && !!actor.companyId &&
      String(actor.companyId) === String(shipment.deliveryProviderCompanyId);
    if (!isCarrier && !handoffConfirmedBy(shipment, 'delivered', actor)) return;
    if (!shipment.rentalId || shipment.orderId || shipment.bookingId ||
        (shipment.sourceType && shipment.sourceType !== 'rental') ||
        shipment.legType !== 'delivery' || shipment.status !== 'delivered') return;

    const url = `${this.url}/${encodeURIComponent(shipment.rentalId)}`;
    const rental = await firstValueFrom(this.http.get<RentalRecord>(url));
    if (String(rental.companyId) !== String(shipment.supplierCompanyId) ||
        (shipment.customerId && String(rental.customerId) !== String(shipment.customerId)) ||
        rental.delivery.method !== 'delivery' || rental.status !== 'approved' || rental.payment?.status !== 'paid') return;

    const at = shipment.deliveredAt || new Date().toISOString();
    const deliveryActor = shipment.deliveryProof?.handoff?.confirmedByUserId;
    const saved = await firstValueFrom(this.http.put<RentalRecord>(url, {
      status: 'delivered',
      statusHistory: [...rental.statusHistory, {
        status: 'delivered', at, byUserId: deliveryActor || actor.id,
        note: deliveryActor ? 'Customer confirmed receipt.' : 'Carrier confirmed rental delivery.',
      }],
    }));
    this.alerts.rentalChanged(rental, saved);
  }

  async updateCompanyStatus(
    id: string, companyId: string, actorId: string, status: RentalAction, demo: boolean,
    condition?: string, notes?: string, damageCharge = 0,
  ): Promise<RentalRecord> {
    const url = `${this.url}/${encodeURIComponent(id)}`;
    const rental = await firstValueFrom(this.http.get<RentalRecord>(url));
    if (rental.companyId !== companyId) throw new Error('Rental not found for your company.');

    const allowed: Record<RentalAction, string[]> = {
      approved: ['pending'], rejected: ['pending'], delivered: ['approved'], returned: ['delivered', 'overdue'],
    };
    if (!allowed[status].includes(rental.status)) {
      throw new Error('The rental status has changed. Refresh the list and try again.');
    }

    if (status === 'delivered' && rental.payment?.status !== 'paid') {
      throw new Error('Wait for the customer to pay before handing over this rental.');
    }

    let carrierReturnDate: string | null = null;
    if (rental.delivery.method === 'delivery' && (status === 'delivered' || status === 'returned')) {
      const leg = status === 'returned' ? 'return' : 'delivery';
      const shipments = await this.injector.get(OrderShipmentService).getLinked('rental', id, companyId);
      const shipment = deliveredShipment(shipments, leg);
      if (!shipment) throw new Error('Wait for the delivery provider to confirm this shipment.');
      if (leg === 'return' && shipment.deliveredAt && Number.isFinite(Date.parse(shipment.deliveredAt))) {
        carrierReturnDate = returnDateInJordan(new Date(shipment.deliveredAt));
      }
    }

    if (status === 'approved') {
      // decision 23 (revised): a request whose start day has arrived can no longer be accepted; it can only be rejected
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
      if (rental.period.startDate.slice(0, 10) <= today) throw new Error('This request was not accepted before its start date, so it can only be rejected.');
      const product = await this.getRentalProduct(rental.productId, demo);
      if (!product || product.companyId !== companyId) throw new Error('Rental stock is unavailable for this product.');
      const others = (await this.getByProduct(rental.productId)).filter(item => item.id !== id);
      const blocked = periodError(product.availability, rental.period.startDate, rental.period.endDate);
      if (blocked) throw new Error(blocked);
      const available = availableQuantity(product.stock.forRent, others, rental.period.startDate, rental.period.endDate, bufferOfProduct(product));
      if (rental.quantity > available) throw new Error(`Only ${available} units are available for this rental.`);
    }

    const now = new Date();
    const update: Partial<RentalRecord> = {
      status,
      statusHistory: [...rental.statusHistory, { status, at: now.toISOString(), byUserId: actorId, note: notes?.trim() ?? '' }],
    };
    if (status === 'rejected') Object.assign(update, this.refundRental(rental, 'Rejected by company', now.toISOString()));
    if (status === 'delivered') {
      // INV-06: the condition at hand-over is the baseline for the damage assessment on return (the existing field returnCheck.conditionBefore, no schema change)
      const before = normalizeCondition(condition);
      if (condition && !before) throw new Error('Choose the condition of the equipment at hand-over.');
      if (before) {
        update.returnCheck = {
          conditionBefore: conditionLabel(before), conditionAfter: rental.returnCheck?.conditionAfter ?? '', damageCharge: rental.returnCheck?.damageCharge ?? 0, notes: rental.returnCheck?.notes ?? '',
          ...(rental.returnCheck?.settlement ? { settlement: rental.returnCheck.settlement } : {}),
        };
      }
    }
    if (status === 'returned') {
      if (!condition) throw new Error('Select the condition of the returned equipment.');
      if (!Number.isFinite(damageCharge) || damageCharge < 0 ||
          (condition !== 'Damaged' && damageCharge > 0)) {
        throw new Error('Enter a valid damage charge for damaged equipment.');
      }
      const actualReturnDate = carrierReturnDate ?? returnDateInJordan(now);
      if ((rental.pricing?.deposit ?? 0) > 0 && damageCharge > calculateReturnSettlement(rental, actualReturnDate, 0).depositRefund) {
        throw new Error('The damage charge cannot exceed the remaining held deposit.');
      }
      const settlement = calculateReturnSettlement(rental, actualReturnDate, damageCharge);
      const depositPayment = refundMockPayment(
        rental.payment, 'rental', id, 'Deposit returned after equipment return', now.toISOString(), settlement.depositRefund,
      );
      // Decision 7: the early-return refund follows the policy saved at checkout (default: none); it is made once only.
      const early = earlyReturnRefund(rental, actualReturnDate);
      const payment = early.refund > 0
        ? refundMockPayment(depositPayment ?? rental.payment, 'rental', id, EARLY_RETURN_REASON, now.toISOString(), early.refund) ?? depositPayment
        : depositPayment;
      if (payment) update.payment = payment;
      if (rental.pricing && settlement.depositHeld > 0) {
        update.pricing = {
          ...rental.pricing,
          depositStatus: settlement.depositDeducted === 0 ? 'refunded'
            : settlement.depositRefund > 0 ? 'partially_refunded' : 'forfeited',
        };
      }
      update.delivery = {
        ...rental.delivery,
        actualReturnDate,
      };
      update.returnCheck = {
        conditionBefore: rental.returnCheck?.conditionBefore ?? '',
        conditionAfter: condition,
        damageCharge: settlement.damageCharge,
        settlement,
        earlyReturn: early,
        notes: notes?.trim() ?? '',
      };
    }

    const saved = await firstValueFrom(this.http.put<RentalRecord>(url, update));
    this.alerts.rentalChanged(rental, saved);
    return saved;
  }


  /**
   * O32: the customer moves the dates of their own rental after confirming the exact difference shown to them. Re-reads the
   * rental, re-checks the rules and the shared availability (without this rental), then charges or refunds the difference in mock
   * money and appends the change to the history. No fee or penalty is added.
   */
  /** O32: what a date change would cost, read only. The same check runs again when the customer confirms. */
  async previewDateChange(id: string, customerId: string, startDate: string, endDate: string): Promise<{ rental: RentalRecord; check: DateChangeCheck }> {
    const rental = await this.getById(id, customerId);
    if (!rental) throw new Error('Rental not found for your account.');
    if (!rental.payment) throw new Error('Pay for your approved rental before changing the dates.');
    const product = await this.products.getById(rental.productId);
    if (!product?.rental || product.companyId !== rental.companyId) throw new Error('This equipment is unavailable for a date change.');
    const blocked = periodError(product.availability, startDate, endDate);
    if (blocked) return { rental, check: { problem: blocked, newSubtotal: 0, difference: 0, days: 0 } };
    const others = (await this.getByProduct(rental.productId)).filter((r) => r.id !== rental.id);
    const free = availableQuantity(product.stock.forRent, others, startDate, endDate, bufferOfProduct(product));
    return { rental, check: checkDateChange(rental, startDate, endDate, product.rental, free, returnDateInJordan()) };
  }

  async changeDatesByCustomer(id: string, customerId: string, startDate: string, endDate: string, confirmedDifference: number): Promise<RentalRecord> {
    const { rental, check } = await this.previewDateChange(id, customerId, startDate, endDate);
    if (check.problem) throw new Error(check.problem);
    if (Math.abs(check.difference - confirmedDifference) > 0.0005) throw new Error('The price changed. Check the new amount and confirm again.');

    const at = new Date().toISOString();
    const from = { startDate: rental.period.startDate, endDate: rental.period.endDate };
    const to = { startDate, endDate };
    const update: Partial<RentalRecord> = {
      period: { ...rental.period, ...to, days: check.days } as RentalRecord['period'],
      delivery: {
        ...rental.delivery,
        deliveryDate: rental.delivery.deliveryDate === from.startDate ? startDate : rental.delivery.deliveryDate,
        returnDate: rental.delivery.returnDate === from.endDate ? endDate : rental.delivery.returnDate,
      },
      statusHistory: [...rental.statusHistory, { status: rental.status, at, byUserId: customerId, note: `Dates changed from ${from.startDate} – ${from.endDate} to ${startDate} – ${endDate}` }],
      modifications: [...(rental.modifications ?? []), { at, byUserId: customerId, from, to, difference: check.difference }],
    };
    if (rental.pricing) {
      const total = Math.round(((rental.pricing.total ?? 0) + check.difference) * 1000) / 1000;
      update.pricing = { ...rental.pricing, subtotal: check.newSubtotal, total };
    }
    if (check.difference > 0 && rental.payment) {
      update.payment = { ...rental.payment, amount: Math.round((rental.payment.amount + check.difference) * 1000) / 1000,
        adjustments: [...((rental.payment as { adjustments?: unknown[] }).adjustments ?? []), { type: 'charge', amount: check.difference, reason: DATE_CHANGE_REASON, at }] } as RentalRecord['payment'];
    } else if (check.difference < 0) {
      const refunded = refundMockPayment(rental.payment, 'rental', id, DATE_CHANGE_REASON, at, -check.difference);
      if (refunded) update.payment = refunded;
    }
    const saved = await firstValueFrom(this.http.put<RentalRecord>(`${this.url}/${encodeURIComponent(id)}`, update));
    this.alerts.rentalDatesChanged(rental, saved);
    return saved;
  }

  async getByEvent(eventId: string): Promise<RentalRecord[]> {
    const customer = this.auth.user();
    if (!customer || customer.role !== 'customer' || !eventId) return [];
    const customerId = customer.id;

    try {
      const records = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { eventId, customerId } }),
      );
      if (this.auth.user()?.id !== customerId) return [];
      return records.filter(record => record.eventId === eventId && record.customerId === customerId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async getByCustomer(customerId: string): Promise<RentalRecord[]> {
    try {
      const rentals = await firstValueFrom(
        this.http.get<RentalRecord[]>(this.url, { params: { customerId } }),
      );
      // MockAPI can match part of an ID.
      const owned = rentals.filter(rental => rental.customerId === customerId);
      return Promise.all(owned.map(rental => this.expireRental(rental)));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }
}
