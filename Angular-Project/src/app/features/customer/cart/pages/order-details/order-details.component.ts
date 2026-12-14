import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { OrderService } from '../../order.service';
import type { OrderRecord } from '../../order.service';
import { EquipmentHandoffService } from '../../equipment-handoff.service';
import type { DeliveryShipment, HandoffStep } from '../../../../../members/dana/delivery/delivery-rules';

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
  deliveryShipments: DeliveryShipment[] = [];
  loadingDeliveryShipments = false;
  confirmingHandoff = false;
  handoffError = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private orderService: OrderService,
    private companyService: CompanyService,
    public handoffs: EquipmentHandoffService,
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
      await this.loadDeliveryShipments();
    } catch {
      this.errorMessage = 'Could not load this order. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  async loadDeliveryShipments(): Promise<void> {
    const record = this.order;
    if (!record || this.loadingDeliveryShipments) return;
    this.loadingDeliveryShipments = true;
    this.handoffError = '';
    try {
      this.deliveryShipments = await this.handoffs.listForCustomer('order', record);
    } catch {
      this.handoffError = 'Could not load the linked shipments. Try refreshing.';
    } finally {
      this.loadingDeliveryShipments = false;
    }
  }

  async confirmHandoff(shipment: DeliveryShipment, step: HandoffStep): Promise<void> {
    if (this.confirmingHandoff || this.loadingDeliveryShipments) return;
    this.confirmingHandoff = true;
    this.handoffError = '';
    try {
      await this.handoffs.confirm(shipment, step);
      await this.loadOrder();
    } catch (error) {
      this.handoffError = error instanceof Error ? error.message : 'Could not confirm the handoff.';
    } finally {
      this.confirmingHandoff = false;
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
