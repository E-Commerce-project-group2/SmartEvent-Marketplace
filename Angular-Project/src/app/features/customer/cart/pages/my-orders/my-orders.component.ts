import { newestRequests } from '../../newest-requests';
import { Component, OnInit } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import { OrderService } from '../../order.service';
import type { OrderRecord } from '../../order.service';

@Component({
  selector: 'app-my-orders',
  standalone: false,
  templateUrl: './my-orders.component.html',
  styleUrls: ['./my-orders.component.css'],
})
export class MyOrdersComponent implements OnInit {
  orders: OrderRecord[] = [];
  statuses: string[] = [];
  selectedStatus = '';
  loading = false;
  errorMessage = '';

  constructor(private auth: AuthService, private orderService: OrderService) {}

  ngOnInit(): void {
    void this.loadOrders();
  }

  get visibleOrders(): OrderRecord[] {
    if (!this.selectedStatus) return this.orders;

    return this.orders.filter(order => order.status === this.selectedStatus);
  }

  async loadOrders(): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';

    try {
      this.orders = newestRequests(await this.orderService.getByCustomer(customerId));
      this.statuses = [...new Set(this.orders.map(order => order.status))].sort();
    } catch {
      this.errorMessage = 'Could not load your orders. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
