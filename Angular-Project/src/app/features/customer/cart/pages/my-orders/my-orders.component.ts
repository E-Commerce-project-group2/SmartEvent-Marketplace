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
  /** ORD-05: text typed in the search box (order number or product name). */
  searchText = '';
  loading = false;
  errorMessage = '';

  constructor(private auth: AuthService, private orderService: OrderService) {}

  ngOnInit(): void {
    void this.loadOrders();
  }

  /** The orders that match the chosen status AND the search text. */
  get visibleOrders(): OrderRecord[] {
    const search = this.searchText.trim().toLowerCase();

    return this.orders.filter(order => {
      // 1. the status filter
      if (this.selectedStatus && order.status !== this.selectedStatus) return false;

      // 2. the search: look in the order number and in the product names
      if (!search) return true;
      const productNames = order.items.map(item => item.nameSnapshot).join(' ');
      const text = (order.orderNumber + ' ' + productNames).toLowerCase();
      return text.includes(search);
    });
  }

  /** True when the search box or the status filter is in use. */
  get hasFilters(): boolean {
    return this.searchText.trim() !== '' || this.selectedStatus !== '';
  }

  clearFilters(): void {
    this.searchText = '';
    this.selectedStatus = '';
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
