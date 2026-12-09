import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { RentalService } from '../../../rentals/rental.service';
import type { RentalRecord } from '../../../rentals/rental.service';
import { MasterOrderService } from '../../master-order.service';
import type { MasterOrderRecord } from '../../master-order.service';
import { OrderService } from '../../order.service';
import type { OrderRecord } from '../../order.service';

@Component({
  selector: 'app-order-confirmation',
  standalone: false,
  templateUrl: './order-confirmation.component.html',
  styleUrls: ['./order-confirmation.component.css'],
})
export class OrderConfirmationComponent implements OnInit {
  orders: OrderRecord[] = [];
  rentals: RentalRecord[] = [];
  masterOrder: MasterOrderRecord | null = null;
  checkoutDetailsUnavailable = false;
  loading = false;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private orderService: OrderService,
    private rentalService: RentalService,
    private masterOrders: MasterOrderService,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    const customerId = this.auth.user()?.id;
    if (!id || !customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';
    this.orders = [];
    this.rentals = [];
    this.masterOrder = null;
    this.checkoutDetailsUnavailable = false;
    try {
      const order = await this.orderService.getById(id, customerId);
      if (!order) return;

      this.orders = [order];
      if (order.checkoutId) {
        const checkoutId = order.checkoutId;
        const [related, rentals, masterOrder] = await Promise.allSettled([
          this.orderService.getByCustomer(customerId),
          this.rentalService.getByCustomer(customerId),
          this.masterOrders.getByCheckoutId(checkoutId, customerId),
        ]);
        if (related.status === 'fulfilled') {
          this.orders.push(...related.value.filter(item =>
            item.id !== order.id && item.checkoutId === checkoutId && item.customerId === customerId,
          ));
        }
        if (rentals.status === 'fulfilled') {
          this.rentals = rentals.value.filter(item => item.checkoutId === checkoutId && item.customerId === customerId);
        }
        if (masterOrder.status === 'fulfilled') this.masterOrder = masterOrder.value;
        this.checkoutDetailsUnavailable = [related, rentals, masterOrder].some(result => result.status === 'rejected');
      }
    } catch {
      this.errorMessage = 'Could not load your order confirmation. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
