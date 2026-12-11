import { termsSnapshot } from '../../../../../core/integration/rental-lifecycle';
import { bufferOfProduct } from '../../../../../core/integration/equipment-calendar';
import { Component, ElementRef, NgZone, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { UserService } from '../../../../../core/data/user.service';
import { convertFromJod } from '../../../../../core/i18n/currency';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../../../rentals/rental-estimate';
import { RentalService } from '../../../rentals/rental.service';

import { CartCheckoutService } from '../../cart-checkout.service';
import { MasterOrderService } from '../../master-order.service';
import { rentalMasterTotals } from '../../../../../core/integration/master-order-reconcile';
import { periodError } from '../../../../../core/services/availability-periods';
import { verifyCheckoutEvents } from '../../checkout-events';
import { EventService } from '../../../events/services/event.service';
import { loadPayPal, PAYPAL_CURRENCY, PayPalButtonsOptions } from './paypal';

type CreateActions = Parameters<PayPalButtonsOptions['createOrder']>[1];
type ApproveActions = Parameters<PayPalButtonsOptions['onApprove']>[1];

@Component({
  selector: 'app-payment',
  standalone: false,
  templateUrl: './payment.component.html',
  styleUrls: ['./payment.component.css'],
})
export class PaymentComponent implements OnInit {
  rentalAmount = 0;
  rentalLoading = false;
  /** PAY-02: saved on the orders and rentals. The provider stays 'mock' (Sandbox test money), so refunds and the admin pages keep working. */
  method = 'paypal';
  busy = false;
  message = '';
  cartPaid = false;
  /** Set as soon as PayPal took the payment, so a failed save can be retried without paying twice. */
  paypalRef = '';
  paypalLoadError = '';
  private paypalContainer: HTMLElement | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private auth: AuthService,
    private users: UserService,
    private rentals: RentalService,
    private cartCheckout: CartCheckoutService,
    private events: EventService,
    private masterOrders: MasterOrderService,
    private language: LanguageService,
    private zone: NgZone,
  ) {}

  /** Angular calls this when the PayPal box appears on the page: the PayPal buttons are drawn inside it. */
  @ViewChild('paypalButtons') set paypalButtons(ref: ElementRef<HTMLElement> | undefined) {
    const container = ref?.nativeElement ?? null;
    if (container && container !== this.paypalContainer) void this.showPayPalButtons(container);
    this.paypalContainer = container;
  }

  async ngOnInit(): Promise<void> {
    const customer = this.auth.user();
    const id = this.params['rentalId'];
    if (!customer || !id) return;
    this.rentalLoading = true;
    try {
      const rental = await this.rentals.getById(id, customer.id);
      if (!rental?.pricing || rental.status !== 'approved') {
        this.message = 'This rental is not awaiting payment.';
        return;
      }
      this.rentalAmount = rental.pricing.total;
    } catch {
      this.message = 'Could not load the rental payment.';
    } finally {
      this.rentalLoading = false;
    }
  }

  get requestOnly(): boolean {
    return !!this.params['productId'] || (!!this.cartDraft && !this.cartDraft.lines.some(line => line.item.mode === 'buy'));
  }

  /** True while this page still has to take a payment with PayPal. */
  get needsPayment(): boolean {
    return !this.requestOnly && !this.cartDraft?.paymentMethod && !this.paypalRef;
  }

  get params() {
    return this.route.snapshot.queryParams;
  }

  get cartDraft() {
    const customerId = this.auth.user()?.id;
    const id = this.params['cartCheckout'];
    return customerId && id ? this.cartCheckout.get(id, customerId) : null;
  }

  get amount(): number {
    if (this.params['rentalId']) return this.rentalAmount;
    if (this.params['cartCheckout']) return this.cartDraft?.lines.filter(line => line.item.mode === 'buy')
      .reduce((sum, line) => Math.round((sum + line.total) * 1000) / 1000, 0) ?? 0;
    return Number(this.params['amount']);
  }

  /** The amount PayPal charges in US dollars, from the team's approved exchange-rate table. Null while no rate is available. */
  get usdAmount(): number | null {
    return convertFromJod(this.amount, PAYPAL_CURRENCY, this.language.rates());
  }

  private async showPayPalButtons(container: HTMLElement): Promise<void> {
    this.paypalLoadError = '';
    try {
      const paypal = await loadPayPal();
      // PayPal calls these functions from outside Angular, so each one runs inside the zone to update the page.
      await paypal.Buttons({
        style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'paypal' },
        createOrder: (_data, actions) => this.zone.run(() => this.startPayPalOrder(actions)),
        onApprove: (_data, actions) => this.zone.run(() => this.finishPayPalPayment(actions)),
        onCancel: () => this.zone.run(() => { this.message = 'PayPal payment was cancelled. No money was taken.'; }),
        onError: () => this.zone.run(() => { this.message ||= 'PayPal could not complete the payment. Please try again.'; }),
      }).render(container);
    } catch (error) {
      this.zone.run(() => { this.paypalLoadError = error instanceof Error ? error.message : 'Could not load PayPal.'; });
    }
  }

  /** Runs when the customer clicks a PayPal button: the same checks as the save, so no money is taken for an order that cannot be saved. */
  private async startPayPalOrder(actions: CreateActions): Promise<string> {
    this.message = '';
    try {
      if (this.busy || this.rentalLoading) throw new Error('Please wait a moment and try again.');
      const usd = this.usdAmount;
      if (usd === null || usd <= 0) throw new Error('The amount in US dollars is not available yet. Reload the page and try again.');
      await this.checkBeforePayment();
      return await actions.order.create({
        purchase_units: [{ amount: { currency_code: PAYPAL_CURRENCY, value: usd.toFixed(2) } }],
      });
    } catch (error) {
      this.message = error instanceof Error ? error.message : 'Could not start the PayPal payment.';
      throw error; // PayPal closes its window
    }
  }

  private async checkBeforePayment(): Promise<void> {
    const customer = this.auth.user();
    if (!customer) throw new Error('Sign in to pay.');
    const draft = this.cartDraft;
    if (draft) {
      await this.cartCheckout.checkBeforePayment(draft);
    } else if (this.params['rentalId']) {
      const rental = await this.rentals.payableRental(this.params['rentalId'], customer.id);
      if (rental.payment?.status === 'paid') throw new Error('This rental is already paid.');
      if (rental.pricing?.total !== this.rentalAmount) throw new Error('The rental total changed. Reload the page to see the new total.');
    } else {
      throw new Error('Return to checkout and review your order.');
    }
  }

  /** The customer approved in the PayPal window: take (capture) the payment, then save the orders or the rental. */
  private async finishPayPalPayment(actions: ApproveActions): Promise<void> {
    this.busy = true;
    this.message = '';
    try {
      const capture = await actions.order.capture();
      if (capture.status !== 'COMPLETED') throw new Error('PayPal did not complete the payment.');
      this.paypalRef = `PAYPAL-${capture.id}`;
    } catch {
      this.message = 'PayPal could not complete the payment. Please try again.';
      return;
    } finally {
      this.busy = false;
    }
    await this.savePayment();
  }

  /**
   * The form button: sends rental requests, finishes a checkout that is already paid, or retries a save after PayPal took the payment.
   * The template shows this button only when no PayPal payment is needed (needsPayment is false).
   */
  async pay(): Promise<void> {
    const customer = this.auth.user();
    if (!customer || this.busy) return;

    if (this.params['cartCheckout'] || this.params['rentalId']) {
      await this.savePayment();
      return;
    }

    const { productId, startDate, endDate, addressId, checkoutId } = this.params;
    const quantity = Number(this.params['quantity']);
    const eventId = this.route.snapshot.queryParamMap.get('eventId');
    this.message = '';
    if (!productId || !checkoutId || !Number.isSafeInteger(quantity) || quantity < 1) {
      this.message = 'Return to checkout and review your rental.';
      return;
    }

    this.busy = true;
    try {
      const existing = (await this.rentals.getByCustomer(customer.id))
        .find(rental => rental.checkoutId === checkoutId);
      if (existing) {
        await this.router.navigate(['/rentals/confirmation', existing.id]);
        return;
      }

      const product = await this.rentals.getRentalProduct(productId, this.params['demo'] === '1');
      if (!product?.rental) {
        this.message = 'This product is unavailable for rent.';
        return;
      }
      // decision 28: the same rental window and blocked periods as the cart checkout, approval and AvailabilityService
      const dateError = rentalDateError(product.rental, startDate, endDate) || periodError(product.availability, startDate, endDate);
      if (dateError) {
        this.message = dateError;
        return;
      }
      const days = rentalDays(startDate, endDate);
      const [reservations, profile] = await Promise.all([
        this.rentals.getByProduct(productId),
        this.users.getById(customer.id),
      ]);
      const address = profile?.addresses.find(item => item.id === addressId) ?? null;
      const cost = rentalCost(product.rental, days, quantity, true);
      if (!address || cost.total !== this.amount ||
          quantity > availableQuantity(product.stock.forRent, reservations, startDate, endDate, bufferOfProduct(product))) {
        this.message = 'Availability, price or address changed. Return to checkout to review.';
        return;
      }
      await verifyCheckoutEvents(this.events, customer.id, [eventId]);
      const now = new Date().toISOString();
      const rental = await this.rentals.create({
        rentalNumber: `RNT-${checkoutId.slice(-8).toUpperCase()}`,
        customerId: customer.id,
        companyId: product.companyId,
        productId: product.id,
        eventId,
        productSnapshot: { name: product.name },
        quantity,
        period: { startDate, endDate, days },
        pricing: { ...cost, currency: 'JOD', unitPricePerDay: product.rental.dailyPrice, extraFees: [],
          depositStatus: null, lateFeePerDay: product.rental.lateFeePerDay,
          terms: termsSnapshot(product.rental, now) },
        delivery: { method: 'delivery', address, deliveryDate: startDate, returnDate: endDate, actualReturnDate: null },
        status: 'pending',
        statusHistory: [{ status: 'pending', at: now, byUserId: customer.id, note: '' }],
        returnCheck: { conditionBefore: '', conditionAfter: '', damageCharge: 0, notes: '' },
        checkoutId,
        createdAt: now,
      });
      await this.router.navigate(['/rentals/confirmation', rental.id]);
    } catch {
      this.message = 'Could not finish checkout. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  /** Saves the cart checkout or the rental payment, with the PayPal reference when PayPal took the payment. */
  private async savePayment(): Promise<void> {
    const customer = this.auth.user();
    if (!customer) return;
    if (this.params['cartCheckout']) await this.payCart();
    else if (this.params['rentalId']) await this.payRental(customer.id, this.params['rentalId']);
  }

  private async payRental(customerId: string, id: string): Promise<void> {
    if (this.rentalLoading) return;
    this.busy = true;
    this.message = '';
    try {
      const rental = await this.rentals.payApprovedRental(id, customerId, this.method, this.paypalRef || undefined);
      const totals = rentalMasterTotals(rental.pricing);
      if (rental.checkoutId && rental.payment && totals) {
        await this.masterOrders.addAllocation(rental.checkoutId, customerId, {
          type: 'rental', id, amount: rental.payment.amount, transactionRef: rental.payment.transactionRef,
          at: new Date().toISOString(),
        }, totals);
      }
      await this.router.navigate(['/rentals/order', id]);
    } catch (error) {
      this.message = error instanceof Error ? error.message : 'Could not finish rental payment.';
    } finally {
      this.busy = false;
    }
  }

  private async payCart(): Promise<void> {
    const draft = this.cartDraft;
    this.message = '';
    if (!draft) {
      this.message = 'Return to checkout and review your cart.';
      return;
    }

    this.busy = true;
    try {
      const confirmationId = await this.cartCheckout.pay(draft, this.method, this.paypalRef || undefined);
      if (confirmationId && await this.router.navigate(['/cart/confirmation', confirmationId])) return;
      this.cartPaid = true;
    } catch (error) {
      this.message = error instanceof Error ? error.message : 'Could not finish checkout. Please try again.';
    } finally {
      this.busy = false;
    }
  }
}
