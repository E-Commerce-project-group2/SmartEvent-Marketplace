import { Component, OnInit } from '@angular/core';
import { DeliveryCycleService } from '../../../../core/integration/delivery-cycle.service';
import type { ShippableRow } from '../../../../core/integration/delivery-cycle.service';
import { quoteLeg } from '../../../../core/integration/delivery-cycle';
import type { DeliveryContract } from '../../../../core/integration/delivery-cycle';
import { AuthService } from '../../../../core/auth/auth.service';
import { carrierPickedUpOrder, deliveredShipment, OrderShipmentService } from '../../../customer/cart/order-shipment.service';
import type { LinkedShipment } from '../../../customer/cart/order-shipment.service';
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
  shipments: LinkedShipment[] = [];
  loadingShipments = false;
  shipmentError = '';
  shipmentRow: ShippableRow | null = null;
  carrierOptions: { contract: DeliveryContract; name: string }[] = [];
  selectedContractId = '';
  /** The pickup time you choose for the delivery provider (approved 2026-12-11) - required before requesting; the provider only confirms it, never retypes it. */
  requestedPickupAt = '';
  requestingShipment = false;
  shipmentRequestError = '';
  shipmentMessage = '';
  private shipmentRequest = 0;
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
    private shipmentService: OrderShipmentService,
    private deliveryCycle: DeliveryCycleService,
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
    this.selectedContractId = '';
    this.requestedPickupAt = '';
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    void this.loadShipments();
  }

  async loadShipments(): Promise<void> {
    const order = this.selectedOrder;
    const request = ++this.shipmentRequest;
    this.shipments = [];
    this.shipmentRow = null;
    this.carrierOptions = [];
    this.shipmentError = '';
    this.loadingShipments = false;
    if (!order || order.delivery.method !== 'delivery') return;

    this.loadingShipments = true;
    try {
      const shipments = await this.shipmentService.getLinked('order', order.id, order.companyId);
      if (request !== this.shipmentRequest) return;
      this.shipments = shipments;
      if (!['confirmed', 'shipped'].includes(order.status) ||
          shipments.some(shipment => !['failed', 'cancelled'].includes(shipment.status))) return;

      try {
        const rows = await this.deliveryCycle.shippable();
        const row = rows.find(entry => entry.source.type === 'order' && entry.source.id === order.id);
        if (request !== this.shipmentRequest || !row) return;
        this.shipmentRow = row;
        if (row.problem) return;
        const [contracts, providers] = await Promise.all([this.deliveryCycle.contracts(), this.deliveryCycle.providers()]);
        if (request !== this.shipmentRequest) return;
        this.carrierOptions = contracts.filter(contract => contract.status === 'active' &&
          contract.supplierCompanyId === order.companyId && contract.serviceAreas.includes(row.governorate))
          .map(contract => ({
            contract,
            name: providers.find(provider => provider.id === contract.deliveryProviderCompanyId)?.name ??
              '#' + contract.deliveryProviderCompanyId,
          }));
      } catch {
        if (request === this.shipmentRequest) this.shipmentRequestError = 'Could not load carrier options. Refresh shipments to try again.';
      }
    } catch {
      if (request === this.shipmentRequest) this.shipmentError = 'Could not load shipments.';
    } finally {
      if (request === this.shipmentRequest) this.loadingShipments = false;
    }
  }

  get selectedQuote() {
    const option = this.carrierOptions.find(option => option.contract.id === this.selectedContractId);
    return option ? quoteLeg(option.contract) : null;
  }

  async requestDelivery(): Promise<void> {
    const row = this.shipmentRow;
    if (!row || !this.selectedQuote || !this.requestedPickupAt || this.requestingShipment || this.saving) return;

    this.requestingShipment = true;
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    try {
      await this.deliveryCycle.requestShipment(row, null, null, this.selectedContractId, this.requestedPickupAt);
      this.shipmentMessage = 'Shipment requested. The provider was notified.';
      this.selectedContractId = '';
      this.requestedPickupAt = '';
      await this.loadShipments();
    } catch (error) {
      this.shipmentRequestError = error instanceof Error ? error.message : 'Could not request this shipment.';
    } finally {
      this.requestingShipment = false;
    }
  }

  close(): void {
    if (this.saving || this.requestingShipment) return;
    this.shipmentRequest++;
    this.selectedOrder = null;
  }

  actions(order: OrderRecord): OrderAction[] {
    return orderActions(order.status, order.delivery.method).filter(action =>
      order.delivery.method !== 'delivery' ||
      ((action !== 'shipped' || this.carrierPickedUp()) && (action !== 'delivered' || this.carrierConfirmed())),
    );
  }

  carrierPickedUp(): boolean {
    return carrierPickedUpOrder(this.shipments);
  }

  carrierConfirmed(): boolean {
    return !!deliveredShipment(this.shipments, 'delivery');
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
      if (status === 'confirmed') await this.loadShipments();
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Could not update this order.';
    } finally {
      this.saving = false;
    }
  }
}
