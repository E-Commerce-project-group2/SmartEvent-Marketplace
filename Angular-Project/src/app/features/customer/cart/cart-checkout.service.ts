import { firstValueFrom } from 'rxjs';
import { QuoteRequestService } from '../events/services/quote-request.service';
import { quoteFulfillmentProblem } from '../../../core/integration/quote-fulfillment';
import { periodError } from '../../../core/services/availability-periods';
import { termsSnapshot } from '../../../core/integration/rental-lifecycle';
import { bufferOfProduct } from '../../../core/integration/equipment-calendar';
import { Injectable } from '@angular/core';
import type { CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';
import { CartService } from '../../../core/services/cart.service';
import { ProductService } from '../../../core/services/product.service';
import { UserService } from '../../../core/data/user.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyService } from '../../../core/data/company.service';
import type { Address } from '../../../core/data/user-company.models';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../rentals/rental-estimate';
import { RentalService } from '../rentals/rental.service';
import { MasterOrderService } from './master-order.service';
import { OrderService } from './order.service';
import { EventService } from '../events/services/event.service';
import { verifyCheckoutEvents } from './checkout-events';
import { ServiceCartService } from '../../../core/integration/service-cart.service';
import type { ServiceRequestResult } from '../../../core/integration/service-cart.service';

interface CheckoutLine {
  item: CartLine;
  product: Product;
  unitPrice: number;
  subtotal: number;
  deliveryFee: number;
  deposit: number;
  total: number;
  days: number;
}

export interface AcceptedQuoteRef {
  eventId: string;
  rfqId: string;
  acceptedQuoteId: string;
}

interface CheckoutDraft {
  id: string;
  customerId: string;
  address: Address;
  quoteKey: string;
  acceptedQuote?: AcceptedQuoteRef;
  lines: CheckoutLine[];
  eventIds?: Record<string, string | null>;
  total: number;
  paymentMethod?: string;
  /** PAY-02: the PayPal reference of the payment. Absent for older checkouts, which keep the mock reference. */
  transactionRef?: string;
  paidAt?: string;
  /** Results of the service requests sent with this checkout. They are requests: decision 10 has them paid later, after the provider accepts (My Bookings). */
  serviceRequests?: ServiceRequestResult[];
}

const money = (value: number): number => Math.round(value * 1000) / 1000;
const draftKey = 'smartevent-cart-checkout:';

@Injectable({ providedIn: 'root' })
export class CartCheckoutService {
  constructor(
    private carts: CartService,
    private products: ProductService,
    private users: UserService,
    private orders: OrderService,
    private rentals: RentalService,
    private events: EventService,
    private masterOrders: MasterOrderService,
    private serviceCart: ServiceCartService,
    private auth: AuthService,
    private companies: CompanyService,
    private quoteRequests: QuoteRequestService,
  ) {}

  /** Checkout and payment are for a signed-in customer account; the route guard is the first check, this is the second. */
  private requireCustomer(customerId: string): void {
    const user = this.auth.user();
    if (!user || user.id !== customerId || user.role !== 'customer') throw new Error('Sign in with a customer account to check out.');
  }

  private acceptedCheckoutId(ref: AcceptedQuoteRef): string {
    return 'rfq-' + encodeURIComponent(ref.rfqId) + '-' + encodeURIComponent(ref.acceptedQuoteId);
  }

  private async acceptedOffer(customerId: string, ref: AcceptedQuoteRef) {
    const requests = await firstValueFrom(this.quoteRequests.list(ref.eventId, customerId));
    const request = requests.find(row => String(row.id) === ref.rfqId &&
      row.eventId === ref.eventId && row.customerId === customerId);
    const quote = request?.quotes.find(row => row.id === ref.acceptedQuoteId);
    if (!request || request.status !== 'awarded' || request.acceptedQuoteId !== ref.acceptedQuoteId ||
        !quote || String(quote.rfqId) !== ref.rfqId || !request.supplierIds.includes(quote.companyId) ||
        quote.currency !== 'JOD' || !Number.isInteger(quote.version) || quote.version < 1 ||
        quote.revisionRequest || request.quotes.some(row => row.companyId === quote.companyId &&
          row.id !== quote.id && row.version >= quote.version)) {
      throw new Error('This accepted quote could not be verified.');
    }
    const problem = quoteFulfillmentProblem(quote);
    if (problem) throw new Error(problem);
    const rentals = quote.items.filter(line => line.kind === 'rental');
    if (quote.items.some(line => line.kind === 'service') || (rentals.length && quote.items.length !== 1)) {
      throw new Error('This checkout supports purchase-only quotes or one rental item.');
    }
    if (new Set(quote.items.map(line => line.itemId)).size !== quote.items.length ||
        quote.items.some(line => !Number.isFinite(line.unitPrice) || line.unitPrice < 0 ||
          !Number.isSafeInteger(line.offeredQuantity) || line.offeredQuantity < 1 ||
          line.subtotal !== money(line.unitPrice * line.offeredQuantity))) {
      throw new Error('The accepted quote contains invalid pricing or quantities.');
    }
    await verifyCheckoutEvents(this.events, customerId, [ref.eventId]);
    return quote;
  }

  async quote(customerId: string, checkoutId?: string, acceptedQuote?: AcceptedQuoteRef) {
    this.requireCustomer(customerId);
    const offer = acceptedQuote ? await this.acceptedOffer(customerId, acceptedQuote) : null;
    if (acceptedQuote) checkoutId = this.acceptedCheckoutId(acceptedQuote);
    const items: CartLine[] = offer && acceptedQuote ? offer.items.map(line => ({
      lineId: line.itemId, productId: line.productId!, mode: line.kind === 'purchase' ? 'buy' : 'rent',
      quantity: line.offeredQuantity, rental: line.rentalPeriod ?? null, unitPriceAtAdd: line.unitPrice,
      eventId: acceptedQuote.eventId, addedAt: offer.createdAt,
    })) : (await this.carts.open(customerId))?.items ?? [];
    // the same list the cart page uses: a supplier that is not approved (or was suspended since) cannot be bought from or rented from
    const approvedSuppliers = new Set((await this.companies.listPublic()).map(company => company.id));
    const products = new Map(await Promise.all([...new Set(items.map(item => item.productId))].map(
      async id => [id, await this.products.getById(id)] as const,
    )));
    const reservations = new Map(await Promise.all([...new Set(items.filter(item => item.mode === 'rent').map(item => item.productId))].map(
      async id => [id, (await this.rentals.getByProduct(id)).filter(rental =>
        !checkoutId || rental.checkoutId !== checkoutId || rental.customerId !== customerId,
      )] as const,
    )));

    const existingOrders = checkoutId ? await this.orders.getByCustomer(customerId) : [];
    const lines: CheckoutLine[] = [];
    for (const [index, item] of items.entries()) {
      const offered = offer?.items[index];
      const product = products.get(item.productId);
      if (!product || product.status !== 'published' || !product.isActive || !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
        throw new Error('An item is unavailable. Review your cart.');
      }
      if (offer && (product.companyId !== offer.companyId || product.isPackage ||
          (item.mode === 'buy' ? product.offerType === 'rent' : product.offerType === 'sale'))) {
        throw new Error('A quoted product is no longer offered by this supplier.');
      }
      if (!approvedSuppliers.has(product.companyId)) throw new Error(`Supplier not approved: ${product.name}`);
      if (item.mode === 'buy') {
        const units = items.filter(line => line.mode === 'buy' && line.productId === item.productId)
          .reduce((sum, line) => sum + line.quantity, 0);
        const alreadyDeducted = existingOrders.filter(order => order.checkoutId === checkoutId &&
          ['confirmed', 'shipped', 'delivered', 'completed'].includes(order.status))
          .flatMap(order => order.items).filter(saved => saved.productId === item.productId)
          .reduce((sum, saved) => sum + saved.quantity, 0);
        if (!product.sale || units > product.stock.forSale + alreadyDeducted) throw new Error(`Not enough sale stock for ${product.name}.`);
        const unitPrice = offered?.unitPrice ?? product.sale.price;
        const subtotal = offered?.subtotal ?? money(unitPrice * item.quantity);
        const deliveryFee = index === 0 ? offer?.deliveryFee ?? 0 : 0;
        lines.push({ item, product, unitPrice, subtotal, deliveryFee, deposit: 0, total: money(subtotal + deliveryFee), days: 0 });
        continue;
      }

      const dates = item.rental;
      const terms = product.rental;
      if (!dates || !terms) throw new Error(`Review the rental dates for ${product.name}.`);
      const error = rentalDateError(terms, dates.startDate, dates.endDate);
      if (error) throw new Error(`${product.name}: ${error}`);
      // Decision 28: the company's rentable window and maintenance (blocked) periods, as in AvailabilityService and company approval.
      const periodProblem = periodError(product.availability, dates.startDate, dates.endDate);
      if (periodProblem) throw new Error(`${product.name}: ${periodProblem}`);
      const otherLines = items.filter(line => line.mode === 'rent' && line.productId === item.productId &&
        line.lineId !== item.lineId && line.rental).map(line => ({
        quantity: line.quantity, status: 'pending', period: line.rental!,
      }));
      const available = availableQuantity(product.stock.forRent,
        [...(reservations.get(item.productId) ?? []), ...otherLines], dates.startDate, dates.endDate, bufferOfProduct(product));
      if (available < item.quantity) throw new Error(`Not enough rental stock for ${product.name} on those dates.`);
      const days = rentalDays(dates.startDate, dates.endDate);
      if (offered && offer) {
        const subtotal = offered.subtotal;
        const unitPrice = offered.unitPrice / days;
        const deliveryFee = offer.deliveryFee ?? 0;
        const deposit = offer.deposit ?? 0;
        lines.push({ item, product, unitPrice, subtotal, deliveryFee, deposit, total: money(subtotal + deliveryFee + deposit), days });
      } else {
        lines.push({ item, product, unitPrice: terms.dailyPrice, days, ...rentalCost(terms, days, item.quantity, true) });
      }
    }

    const key = JSON.stringify(lines.map(({ item, product, unitPrice, subtotal, deliveryFee, deposit }) =>
      [item.lineId, item.productId, item.mode, item.quantity, item.rental?.startDate, item.rental?.endDate, item.eventId ?? null,
        product.companyId, unitPrice, subtotal, deliveryFee, deposit, item.mode === 'rent' ? product.rental?.lateFeePerDay : null],
    ));
    return { lines, key, acceptedQuote, total: money(lines.reduce((sum, line) => sum + line.total, 0)) };
  }

  start(customerId: string, address: Address, quote: Awaited<ReturnType<CartCheckoutService['quote']>>,
    eventIds: Record<string, string | null> = {}): string {
    const id = quote.acceptedQuote ? this.acceptedCheckoutId(quote.acceptedQuote) : crypto.randomUUID();
    const existing = quote.acceptedQuote ? this.get(id, customerId) : null;
    if (existing?.paidAt) return id;
    const draft: CheckoutDraft = {
      id, customerId, address, quoteKey: quote.key, lines: quote.lines, total: quote.total, eventIds, acceptedQuote: quote.acceptedQuote,
    };
    this.save(draft);
    return draft.id;
  }

  get(id: string, customerId: string): CheckoutDraft | null {
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey + id) ?? 'null') as CheckoutDraft | null;
      return draft?.customerId === customerId && draft.id === id ? draft : null;
    } catch {
      return null;
    }
  }

  private save(draft: CheckoutDraft): void {
    sessionStorage.setItem(draftKey + draft.id, JSON.stringify(draft));
  }

  private readonly activeQuoteCheckouts = new Map<string, Promise<string | null>>();

  /** The cart, prices and address must still be the ones the customer reviewed at checkout. */
  private async assertCheckoutUnchanged(draft: CheckoutDraft): Promise<void> {
    const { customerId, id, address } = draft;
    const [quote, user] = await Promise.all([this.quote(customerId, id, draft.acceptedQuote), this.users.getById(customerId)]);
    const currentAddress = user?.addresses.find(entry => entry.id === address.id);
    if (quote.key !== draft.quoteKey || !currentAddress ||
        JSON.stringify(currentAddress) !== JSON.stringify(address)) {
      throw new Error('The cart, prices or address changed. Review checkout again before paying.');
    }
  }

  /** PAY-02: the payment page runs these checks before PayPal takes any money. They run again when the orders are saved. */
  async checkBeforePayment(draft: CheckoutDraft): Promise<void> {
    this.requireCustomer(draft.customerId);
    await this.assertCheckoutUnchanged(draft);
  }

  /** transactionRef is the PayPal reference of the payment; without one a mock reference is used. */
  async pay(draft: CheckoutDraft, method: string, transactionRef?: string): Promise<string | null> {
    if (!draft.acceptedQuote) return this.finishCheckout(draft, method, transactionRef);
    this.requireCustomer(draft.customerId);
    const pending = this.activeQuoteCheckouts.get(draft.id);
    if (pending) return pending;
    const checkout = this.finishCheckout(draft, method, transactionRef);
    this.activeQuoteCheckouts.set(draft.id, checkout);
    try {
      return await checkout;
    } finally {
      this.activeQuoteCheckouts.delete(draft.id);
    }
  }

  private async finishCheckout(draft: CheckoutDraft, method: string, transactionRef?: string): Promise<string | null> {
    const { customerId, id, address } = draft;
    this.requireCustomer(customerId);
    if (draft.acceptedQuote && id !== this.acceptedCheckoutId(draft.acceptedQuote)) throw new Error('Invalid quote checkout.');
    const references = draft.acceptedQuote ? { rfqId: draft.acceptedQuote.rfqId, acceptedQuoteId: draft.acceptedQuote.acceptedQuoteId } : {};
    const eventFor = (line: CheckoutLine): string | null => {
      if (draft.acceptedQuote) return draft.acceptedQuote.eventId;
      const selected = draft.eventIds?.[line.item.lineId];
      return selected === undefined ? line.item.eventId ?? null : selected;
    };
    const groups = new Map<string, { companyId: string; eventId: string | null; lines: CheckoutLine[] }>();
    const rentalLines = draft.lines.filter(line => line.item.mode === 'rent');
    for (const line of draft.lines.filter(entry => entry.item.mode === 'buy')) {
      const companyId = line.product.companyId;
      const eventId = eventFor(line);
      const key = JSON.stringify([companyId, eventId]);
      const group = groups.get(key) ?? { companyId, eventId, lines: [] };
      group.lines.push(line);
      groups.set(key, group);
    }

    const [existingOrders, existingRentals] = await Promise.all([
      this.orders.getByCustomer(customerId), this.rentals.getByCustomer(customerId),
    ]);
    const savedOrders = existingOrders.filter(order => order.checkoutId === id);
    let confirmationId = savedOrders[0]?.id ?? null;
    const doneOrders = new Set(savedOrders.map(order => JSON.stringify([order.companyId, order.eventId ?? null])));
    const doneRentals = new Set(existingRentals.filter(rental => rental.checkoutId === id).map(rental => rental.rentalNumber));
    const rentalNumber = (index: number) => `RNT-${id.slice(-8).toUpperCase()}-${index + 1}`;
    const missingOrders = [...groups.keys()].some(key => !doneOrders.has(key));
    const missingRentals = rentalLines.some((_, index) => !doneRentals.has(rentalNumber(index)));

    if (missingOrders || missingRentals) {
      await this.assertCheckoutUnchanged(draft);

      await verifyCheckoutEvents(this.events, customerId, draft.lines.map(eventFor));

      if (groups.size) {
        draft.paymentMethod ??= method;
        draft.transactionRef ??= transactionRef;
      }
      draft.paidAt ??= new Date().toISOString();
      this.save(draft);
      const paidAt = draft.paidAt;
      const payment = (amount: number) => ({
        provider: 'mock', method: draft.paymentMethod, status: 'paid', amount, currency: 'JOD',
        ...(draft.paymentMethod === 'card' ? { card: { brand: 'visa', last4: '4242' } } : {}),
        transactionRef: draft.transactionRef ?? `MOCK-${id}`, paidAt, refunds: [],
      });

      let index = 0;
      for (const [key, { companyId, eventId, lines }] of groups) {
        index++;
        if (doneOrders.has(key)) continue;
        const total = money(lines.reduce((sum, line) => sum + line.total, 0));
        const order = await this.orders.create({
          orderNumber: `ORD-${id.slice(-8).toUpperCase()}-${index}`, customerId, companyId, eventId,
          items: lines.map(({ item, product, unitPrice, subtotal }) => ({
            productId: product.id, nameSnapshot: product.name, imageSnapshot: product.images[0]?.url ?? '',
            quantity: item.quantity, unitPrice, lineTotal: subtotal,
          })),
          pricing: { subtotal: money(lines.reduce((sum, line) => sum + line.subtotal, 0)),
            deliveryFee: money(lines.reduce((sum, line) => sum + line.deliveryFee, 0)), discount: 0, total, currency: 'JOD' },
          delivery: { method: 'delivery', address, expectedDate: null, deliveredAt: null },
          status: 'placed', statusHistory: [{ status: 'placed', at: paidAt, byUserId: customerId, note: '' }],
          ...references, payment: payment(total), checkoutId: id, createdAt: paidAt,
        });
        confirmationId ??= order.id;
      }

      for (const [index, line] of rentalLines.entries()) {
        const number = rentalNumber(index);
        if (doneRentals.has(number)) continue;
        const { item, product, unitPrice, subtotal, deliveryFee, deposit, total, days } = line;
        const period = item.rental!;
        await this.rentals.create({
          rentalNumber: number, customerId, companyId: product.companyId, productId: product.id, eventId: eventFor(line),
          productSnapshot: { name: product.name, imageUrl: product.images[0]?.url ?? '' }, quantity: item.quantity,
          period: { ...period, days },
          pricing: { unitPricePerDay: unitPrice, subtotal, deliveryFee, deposit, total, extraFees: [],
            depositStatus: null, lateFeePerDay: product.rental?.lateFeePerDay, currency: 'JOD',
            terms: product.rental ? termsSnapshot(product.rental, paidAt) : null },
          delivery: { method: 'delivery', address, deliveryDate: period.startDate,
            returnDate: period.endDate, actualReturnDate: null },
          status: 'pending', statusHistory: [{ status: 'pending', at: paidAt, byUserId: customerId, note: '' }],
          returnCheck: { conditionBefore: '', conditionAfter: '', damageCharge: 0, notes: '' },
          ...references, checkoutId: id, createdAt: paidAt,
        });
      }
    }

    if (groups.size) {
      const orders = await this.orders.getByCustomer(customerId);
      for (const order of orders.filter(order => order.checkoutId === id && order.status === 'placed')) {
        await this.orders.confirmPaidPurchase(order);
      }
    }

    if (draft.acceptedQuote && savedOrders.length && !draft.paidAt) {
      draft.paidAt = savedOrders[0].payment?.paidAt ?? savedOrders[0].createdAt;
    }
    if (draft.paidAt && groups.size) {
      const purchaseLines = draft.lines.filter(line => line.item.mode === 'buy');
      const subtotal = money(purchaseLines.reduce((sum, line) => sum + line.subtotal, 0));
      const deliveryFees = money(purchaseLines.reduce((sum, line) => sum + line.deliveryFee, 0));
      const deposit = money(purchaseLines.reduce((sum, line) => sum + line.deposit, 0));
      await this.masterOrders.saveConfirmed({
        orderNumber: 'MO-' + id.slice(-8).toUpperCase(),
        checkoutId: id,
        customerId,
        status: 'confirmed',
        createdAt: draft.paidAt,
        confirmedAt: new Date().toISOString(),
        totals: { currency: 'JOD', subtotal, discount: 0, deliveryFees, deposit, total: money(subtotal + deliveryFees) },
      });
    }

    if (draft.acceptedQuote) return confirmationId;
    const cart = await this.carts.get(customerId);
    // Mixed checkout: the service lines of the same cart are sent as booking requests carrying this checkoutId. They are not paid here:
    // Decision 10 — each request is paid after the provider accepts it (My Bookings) and is added to this checkout's master order.
    // Each line is revalidated, a duplicate is never sent twice, and a failed line stays in the cart for a retry.
    if (draft.paidAt && this.carts.serviceLines(cart).length) {
      draft.serviceRequests = await this.serviceCart.requestAll(id);
      this.save(draft);
    }
    for (const item of cart?.items ?? []) {
      if (draft.lines.some(line => JSON.stringify(line.item) === JSON.stringify(item))) {
        await this.carts.remove(customerId, item.lineId);
      }
    }
    return confirmationId;
  }
}
