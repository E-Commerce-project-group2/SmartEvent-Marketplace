import { earlyReturnText } from '../../../../../core/integration/rental-lifecycle';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { UserService } from '../../../../../core/data/user.service';
import type { Address } from '../../../../../core/data/user-company.models';
import { CartCheckoutService } from '../../cart-checkout.service';
import { CartService } from '../../../../../core/services/cart.service';
import { CheckoutEventSelectorComponent } from '../../checkout-event-selector.component';

@Component({
  selector: 'app-checkout',
  standalone: false,
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css'],
})
export class CheckoutComponent implements OnInit {
  /** Decision 7: the early-return policy the customer accepts for each rental line (saved on the rental at payment). */
  readonly earlyReturnText = earlyReturnText;
  quote: Awaited<ReturnType<CartCheckoutService['quote']>> | null = null;
  readonly eventSelector = CheckoutEventSelectorComponent;
  eventIds: Record<string, string | null> = {};
  eventSelections: Record<string, (eventId: string | null) => void> = {};
  addresses: Address[] = [];
  addressId = '';
  loading = false;
  errorMessage = '';

  constructor(
    public auth: AuthService,
    private users: UserService,
    private checkout: CartCheckoutService,
    private router: Router,
    private route: ActivatedRoute,
    private carts: CartService,
  ) {}

  /** Set when the guest cart was just merged into this customer's cart: the checkout says so, since the cart page was skipped. */
  get mergeNotice(): boolean { const notice = this.carts.mergeNotice(); return !!notice && notice.userId === this.auth.user()?.id; }

  ngOnInit(): void {
    void this.load();
  }

  get dueNow(): number {
    return this.quote?.lines.filter(line => line.item.mode === 'buy')
      .reduce((sum, line) => Math.round((sum + line.total) * 1000) / 1000, 0) ?? 0;
  }

  get selectedAddress(): Address | undefined {
    return this.addresses.find(address => address.id === this.addressId);
  }

  async load(): Promise<void> {
    const customer = this.auth.user();
    if (!customer || this.loading) return;
    this.loading = true;
    this.errorMessage = '';
    try {
      const params = this.route.snapshot.queryParamMap;
      const eventId = params.get('eventId');
      const rfqId = params.get('rfqId');
      const acceptedQuoteId = params.get('acceptedQuoteId');
      let acceptedQuote;
      if (rfqId !== null || acceptedQuoteId !== null) {
        if (!eventId || !rfqId || !acceptedQuoteId) throw new Error('Missing accepted quote details.');
        acceptedQuote = { eventId, rfqId, acceptedQuoteId };
      }
      const [quote, profile] = await Promise.all([this.checkout.quote(customer.id, undefined, acceptedQuote), this.users.getById(customer.id)]);
      this.quote = quote;
      const previousId = this.route.snapshot.queryParamMap.get('cartCheckout');
      const previous = previousId ? this.checkout.get(previousId, customer.id) : null;
      this.eventIds = {};
      this.eventSelections = {};
      for (const { item } of quote.lines) {
        const saved = previous?.eventIds?.[item.lineId];
        this.eventIds[item.lineId] = saved === undefined ? item.eventId ?? null : saved;
        this.eventSelections[item.lineId] = eventId => { this.eventIds[item.lineId] = eventId; };
      }
      this.addresses = profile?.addresses ?? [];
      this.addressId = (this.addresses.find(address => address.isDefault) ?? this.addresses[0])?.id ?? '';
    } catch (error) {
      this.quote = null;
      this.errorMessage = error instanceof Error ? error.message : 'Could not load checkout.';
    } finally {
      this.loading = false;
    }
  }

  async goToPayment(): Promise<void> {
    const customer = this.auth.user();
    const address = this.selectedAddress;
    if (!customer || !address || !this.quote?.lines.length) return;

    try {
      const cartCheckout = this.checkout.start(customer.id, address, this.quote, this.eventIds);
      this.carts.mergeNotice.set(null);
      await this.router.navigate(['/cart/payment'], { queryParams: { cartCheckout } });
    } catch {
      this.errorMessage = 'Could not start payment. Please try again.';
    }
  }
}
