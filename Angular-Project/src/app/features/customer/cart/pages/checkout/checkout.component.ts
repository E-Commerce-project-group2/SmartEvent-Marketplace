import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { UserService } from '../../../../../core/data/user.service';
import type { Address } from '../../../../../core/data/user-company.models';
import { CartCheckoutService } from '../../cart-checkout.service';

@Component({
  selector: 'app-checkout',
  standalone: false,
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css'],
})
export class CheckoutComponent implements OnInit {
  quote: Awaited<ReturnType<CartCheckoutService['quote']>> | null = null;
  addresses: Address[] = [];
  addressId = '';
  loading = false;
  errorMessage = '';

  constructor(
    public auth: AuthService,
    private users: UserService,
    private checkout: CartCheckoutService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    void this.load();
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
      const [quote, profile] = await Promise.all([this.checkout.quote(customer.id), this.users.getById(customer.id)]);
      this.quote = quote;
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
      const cartCheckout = this.checkout.start(customer.id, address, this.quote);
      await this.router.navigate(['/cart/payment'], { queryParams: { cartCheckout } });
    } catch {
      this.errorMessage = 'Could not start payment. Please try again.';
    }
  }
}
