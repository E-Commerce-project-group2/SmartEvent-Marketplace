import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { OrderService } from '../../order.service';
import type { OrderRecord } from '../../order.service';

@Component({
  selector: 'app-order-details',
  standalone: false,
  templateUrl: './order-details.component.html',
  styleUrls: ['./order-details.component.css'],
})
export class OrderDetailsComponent implements OnInit {
  order: OrderRecord | null = null;
  company: CompanyRecord | null = null;
  loading = false;
  errorMessage = '';
  cancelReason = '';
  cancelling = false;
  cancelError = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private orderService: OrderService,
    private companyService: CompanyService,
  ) {}

  ngOnInit(): void {
    void this.loadOrder();
  }

  async loadOrder(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    const customerId = this.auth.user()?.id;
    if (!id || !customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';

    try {
      this.order = await this.orderService.getById(id, customerId);
      this.company = this.order
        ? await this.companyService.getById(this.order.companyId).catch(() => null)
        : null;
    } catch {
      this.errorMessage = 'Could not load this order. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  async cancel(): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!this.order || !customerId || this.cancelling) return;
    this.cancelling = true;
    this.cancelError = '';
    try {
      this.order = await this.orderService.cancelByCustomer(this.order.id, customerId, this.cancelReason);
    } catch (e) {
      this.cancelError = e instanceof Error ? e.message : 'The order could not be cancelled. Please try again.';
    } finally {
      this.cancelling = false;
    }
  }
}
