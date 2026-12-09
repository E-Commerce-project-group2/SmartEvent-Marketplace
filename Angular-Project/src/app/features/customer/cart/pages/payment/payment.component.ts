import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { UserService } from '../../../../../core/data/user.service';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../../../rentals/rental-estimate';
import { RentalService } from '../../../rentals/rental.service';

import { CartCheckoutService } from '../../cart-checkout.service';
import { verifyCheckoutEvents } from '../../checkout-events';
import { EventService } from '../../../events/services/event.service';

@Component({
  selector: 'app-payment',
  standalone: false,
  templateUrl: './payment.component.html',
  styleUrls: ['./payment.component.css'],
})
export class PaymentComponent {
  method = 'card';
  holderName = '';
  cardNumber = '';
  expiry = '';
  cvc = '';
  simulateFailure = false;
  busy = false;
  message = '';
  cartPaid = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private auth: AuthService,
    private users: UserService,
    private rentals: RentalService,
    private cartCheckout: CartCheckoutService,
    private events: EventService,
  ) {}

  get params() {
    return this.route.snapshot.queryParams;
  }

  get cartDraft() {
    const customerId = this.auth.user()?.id;
    const id = this.params['cartCheckout'];
    return customerId && id ? this.cartCheckout.get(id, customerId) : null;
  }

  get amount(): number {
    if (this.params['cartCheckout']) return this.cartDraft?.total ?? 0;
    return Number(this.params['amount']);
  }

  private testCardError(): string {
    if (!this.holderName.trim()) return 'Enter a demo cardholder name.';
    if (this.cardNumber.replace(/\s/g, '') !== '4242424242424242') {
      return 'Enter the test card number shown above.';
    }

    const expiry = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(this.expiry.trim());
    const now = new Date();
    if (!expiry || new Date(2000 + Number(expiry[2]), Number(expiry[1]), 1) <= now) {
      return 'Enter a valid expiry date in MM/YY format.';
    }
    if (this.cvc !== '123') return 'Enter the test CVC 123.';
    return '';
  }

  async pay(): Promise<void> {
    const customer = this.auth.user();
    if (!customer || this.busy) return;

    if (this.params['cartCheckout']) {
      await this.payCart();
      return;
    }

    const { productId, startDate, endDate, method, addressId, checkoutId } = this.params;
    const quantity = Number(this.params['quantity']);
    const eventId = this.route.snapshot.queryParamMap.get('eventId');
    this.message = '';
    if (!productId || !checkoutId || !Number.isSafeInteger(quantity) || quantity < 1 ||
        (method !== 'delivery' && method !== 'pickup')) {
      this.message = 'Return to checkout and review your rental.';
      return;
    }

    if (this.method === 'card') {
      this.message = this.testCardError();
      if (this.message) return;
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
      const dateError = rentalDateError(product.rental, startDate, endDate);
      if (dateError) {
        this.message = dateError;
        return;
      }
      const days = rentalDays(startDate, endDate);
      const delivery = method === 'delivery';
      const [reservations, profile] = await Promise.all([
        this.rentals.getByProduct(productId),
        delivery ? this.users.getById(customer.id) : Promise.resolve(null),
      ]);
      const address = profile?.addresses.find(item => item.id === addressId) ?? null;
      const cost = rentalCost(product.rental, days, quantity, delivery);
      if ((delivery && !address) || cost.total !== this.amount ||
          quantity > availableQuantity(product.stock.forRent, reservations, startDate, endDate)) {
        this.message = 'Availability, price or address changed. Return to checkout to review.';
        return;
      }
      if (this.simulateFailure) {
        this.message = 'Mock payment declined. Choose success to retry.';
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
          depositStatus: cost.deposit > 0 ? 'held' : null, lateFeePerDay: product.rental.lateFeePerDay },
        delivery: { method, address, deliveryDate: startDate, returnDate: endDate, actualReturnDate: null },
        status: 'pending',
        statusHistory: [{ status: 'pending', at: now, byUserId: customer.id, note: '' }],
        returnCheck: { conditionBefore: '', conditionAfter: '', damageCharge: 0, notes: '' },
        payment: { provider: 'mock', method: this.method, status: 'paid', amount: cost.total, currency: 'JOD',
          ...(this.method === 'card' ? { card: { brand: 'visa', last4: '4242' } } : {}),
          transactionRef: `MOCK-${checkoutId}`, paidAt: now, refunds: [] },
        checkoutId,
        createdAt: now,
      });
      await this.router.navigate(['/rentals/confirmation', rental.id]);
    } catch {
      this.message = 'Could not finish checkout. Please try again.';
    } finally {
      this.cardNumber = '';
      this.cvc = '';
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

    if (!draft.paymentMethod) {
      if (this.method === 'card') {
        this.message = this.testCardError();
        if (this.message) return;
      }
      if (this.simulateFailure) {
        this.message = 'Mock payment declined. Uncheck the simulation option to retry.';
        return;
      }
    }

    this.busy = true;
    try {
      const confirmationId = await this.cartCheckout.pay(draft, this.method);
      if (confirmationId && await this.router.navigate(['/cart/confirmation', confirmationId])) return;
      this.cartPaid = true;
    } catch (error) {
      this.message = error instanceof Error ? error.message : 'Could not finish checkout. Please try again.';
    } finally {
      this.cardNumber = '';
      this.cvc = '';
      this.busy = false;
    }
  }
}
