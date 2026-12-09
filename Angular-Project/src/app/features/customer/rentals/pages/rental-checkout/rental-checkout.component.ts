import { periodError } from '../../../../../core/services/availability-periods';
import { earlyReturnText } from '../../../../../core/integration/rental-lifecycle';
import { bufferOfProduct } from '../../../../../core/integration/equipment-calendar';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { UserService } from '../../../../../core/data/user.service';
import type { Address } from '../../../../../core/data/user-company.models';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../../rental-estimate';
import { RentalService } from '../../rental.service';
import { CheckoutEventSelectorComponent } from '../../../cart/checkout-event-selector.component';

@Component({
  selector: 'app-rental-checkout',
  standalone: false,
  templateUrl: './rental-checkout.component.html',
  styleUrls: ['./rental-checkout.component.css'],
})
export class RentalCheckoutComponent implements OnInit {
  readonly eventSelector = CheckoutEventSelectorComponent;
  eventId: string | null = null;
  readonly setEvent = (eventId: string | null): void => { this.eventId = eventId; };
  checkoutId: string = crypto.randomUUID();
  productId = '';
  productName = '';
  companyName = '';
  customerName = '';
  customerEmail = '';
  customerPhone = '';
  startDate = '';
  endDate = '';
  quantity = 0;
  days = 0;
  demo = false;
  delivery = true;
  addresses: Address[] = [];
  addressId = '';
  cost: ReturnType<typeof rentalCost> | null = null;
  loading = false;
  errorMessage = '';
  retryable = false;

  /** Decision 7: the early-return policy the customer accepts by paying (saved on the rental). */
  earlyReturnPolicyText = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private rentals: RentalService,
    private users: UserService,
    private companies: CompanyService,
  ) {}

  ngOnInit(): void {
    void this.loadCheckout();
  }

  get selectedAddress(): Address | undefined {
    return this.addresses.find(address => address.id === this.addressId);
  }

  async loadCheckout(): Promise<void> {
    if (this.loading) return;
    const customer = this.auth.user();
    if (!customer) return;

    const params = this.route.snapshot.queryParamMap;
    this.checkoutId = params.get('checkoutId') ?? this.checkoutId;
    this.productId = params.get('productId') ?? '';
    this.eventId = params.get('eventId');
    this.startDate = params.get('startDate') ?? '';
    this.endDate = params.get('endDate') ?? '';
    this.quantity = Number(params.get('quantity'));
    this.demo = params.get('demo') === '1' && this.productId === '5';
    const method = params.get('method');
    this.delivery = method === 'delivery';
    this.cost = null;
    this.errorMessage = '';
    this.retryable = false;

    if (!this.productId || !Number.isSafeInteger(this.quantity) || this.quantity < 1 ||
        (method !== 'delivery' && method !== 'pickup')) {
      this.errorMessage = 'Choose equipment, rental dates and a quantity before checkout.';
      return;
    }

    this.loading = true;
    try {
      const product = await this.rentals.getRentalProduct(this.productId, this.demo);
      if (!product?.rental) {
        this.errorMessage = 'This product is unavailable for rent.';
        return;
      }

      const dateError = rentalDateError(product.rental, this.startDate, this.endDate) || periodError(product.availability, this.startDate, this.endDate);
      if (dateError) {
        this.errorMessage = dateError;
        return;
      }

      const [reservations, profile, company] = await Promise.all([
        this.rentals.getByProduct(product.id),
        this.delivery ? this.users.getById(customer.id) : Promise.resolve(null),
        this.companies.getById(product.companyId),
      ]);
      const available = availableQuantity(product.stock.forRent, reservations, this.startDate, this.endDate, bufferOfProduct(product));
      if (this.quantity > available) {
        this.errorMessage = `Only ${available} units are available for these dates. Update your rental details.`;
        return;
      }

      this.productName = product.name;
      this.companyName = company?.name ?? '';
      this.customerName = customer.name;
      this.customerEmail = customer.email;
      this.customerPhone = customer.phone;
      this.addresses = profile?.addresses ?? [];
      const previousAddress = this.addresses.find(address => address.id === params.get('addressId'));
      this.addressId = (previousAddress ?? this.addresses.find(address => address.isDefault) ?? this.addresses[0])?.id ?? '';
      this.days = rentalDays(this.startDate, this.endDate);
      this.cost = rentalCost(product.rental, this.days, this.quantity, this.delivery);
      this.earlyReturnPolicyText = earlyReturnText(product.rental.earlyReturnPolicy);
    } catch {
      this.errorMessage = 'Could not load your rental checkout. Please try again.';
      this.retryable = true;
    } finally {
      this.loading = false;
    }
  }
}
