import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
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
  loading = false;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private orderService: OrderService,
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
    try {
      const order = await this.orderService.getById(id, customerId);
      if (!order) return;

      this.orders = [order];
      if (order.checkoutId) {
        const related = await this.orderService.getByCustomer(customerId);
        this.orders.push(...related.filter(item => item.id !== order.id && item.checkoutId === order.checkoutId));
      }
    } catch {
      this.errorMessage = 'Could not load your order confirmation. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
