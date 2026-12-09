import { Component, OnInit } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserService } from '../../../../core/data/user.service';
import { OrderService, orderActions } from '../../../customer/cart/order.service';
import type { OrderAction, OrderRecord } from '../../../customer/cart/order.service';

@Component({
  selector: 'app-company-manage-orders',
  standalone: false,
  templateUrl: './company-manage-orders.component.html',
  styleUrls: ['./company-manage-orders.component.css'],
})
export class CompanyManageOrdersComponent implements OnInit {
  orders: OrderRecord[] = [];
  customerNames: Record<string, string> = {};
  selectedOrder: OrderRecord | null = null;
  loading = false;
  saving = false;
  errorMessage = '';
  actionError = '';
  readonly labels: Record<OrderAction, string> = {
    confirmed: 'Confirm order', shipped: 'Mark as shipped', delivered: 'Record handover',
    completed: 'Complete order', cancelled: 'Cancel order',
  };

  constructor(
    private auth: AuthService,
    private orderService: OrderService,
    private users: UserService,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';
    try {
      this.orders = await this.orderService.getByCompany(companyId);
      const ids = [...new Set(this.orders.map(order => order.customerId))];
      this.customerNames = {};
      await Promise.all(ids.map(async id => {
        const profile = await this.users.getById(id).catch(() => null);
        if (profile?.name) this.customerNames[id] = profile.name;
      }));
    } catch {
      this.errorMessage = 'Could not load order requests. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  open(order: OrderRecord): void {
    this.actionError = '';
    this.selectedOrder = order;
  }

  close(): void {
    if (!this.saving) this.selectedOrder = null;
  }

  actions(order: OrderRecord): OrderAction[] {
    return orderActions(order.status, order.delivery.method);
  }

  statusClass(status: string): string {
    if (status === 'placed') return 'status-pending';
    if (status === 'cancelled') return 'status-error';
    if (status === 'confirmed' || status === 'delivered' || status === 'completed') return 'status-confirmed';
    return 'status-info';
  }

  async update(order: OrderRecord, status: OrderAction): Promise<void> {
    const actor = this.auth.user();
    if (!actor?.companyId || actor.role !== 'company' || this.saving) return;

    this.saving = true;
    this.actionError = '';
    try {
      const updated = await this.orderService.updateCompanyStatus(order.id, actor.companyId, actor.id, status);
      this.orders = this.orders.map(item => item.id === updated.id ? updated : item);
      this.selectedOrder = updated;
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Could not update this order.';
    } finally {
      this.saving = false;
    }
  }
}
