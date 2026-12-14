import { newestRequests } from '../../../customer/cart/newest-requests';
import { Component, OnInit } from '@angular/core';
import { DeliveryCycleService } from '../../../../core/integration/delivery-cycle.service';
import type { ShippableRow } from '../../../../core/integration/delivery-cycle.service';
import { quoteLeg } from '../../../../core/integration/delivery-cycle';
import type { DeliveryContract } from '../../../../core/integration/delivery-cycle';
import { AuthService } from '../../../../core/auth/auth.service';
import { carrierPickedUpOrder, deliveredShipment, OrderShipmentService } from '../../../customer/cart/order-shipment.service';
import type { LinkedShipment } from '../../../customer/cart/order-shipment.service';
import { EquipmentHandoffService } from '../../../customer/cart/equipment-handoff.service';
import type { HandoffStep } from '../../../../members/dana/delivery/delivery-rules';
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
  /** ORD-07: the chosen status in the filter ('' = all). */
  selectedStatus = '';
  /** ORD-07: text typed in the search box (order number, customer or product). */
  searchText = '';
  selectedOrder: OrderRecord | null = null;
  shipments: LinkedShipment[] = [];
  loadingShipments = false;
  shipmentError = '';
  shipmentRow: ShippableRow | null = null;
  carrierOptions: { contract: DeliveryContract; name: string; failedBefore: boolean }[] = [];
  selectedContractId = '';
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
  };

  constructor(
    private auth: AuthService,
    private orderService: OrderService,
    private users: UserService,
    private shipmentService: OrderShipmentService,
    private deliveryCycle: DeliveryCycleService,
    public handoffs: EquipmentHandoffService,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  /** ORD-07: the statuses an order can have now, in the order they happen ('confirmed' is shown as "Preparing").
   * A purchase cannot be cancelled after payment, so "cancelled" is not offered. */
  readonly statuses: string[] = ['confirmed', 'shipped', 'delivered'];

  /** The orders that match the chosen status AND the search text. */
  get visibleOrders(): OrderRecord[] {
    const search = this.searchText.trim().toLowerCase();

    return this.orders.filter(order => {
      // 1. the status filter
      if (this.selectedStatus && order.status !== this.selectedStatus) return false;

      // 2. the search: look in the order number, the customer name and the product names
      if (!search) return true;
      const customerName = this.customerNames[order.customerId] || '';
      const productNames = order.items.map(item => item.nameSnapshot).join(' ');
      const text = (order.orderNumber + ' ' + customerName + ' ' + productNames).toLowerCase();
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

  async load(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';
    try {
      this.orders = newestRequests(await this.orderService.getByCompany(companyId));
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
            // this delivery company already failed a shipment of this order (shown next to its name)
            failedBefore: shipments.some(shipment => shipment.status === 'failed' &&
              String(shipment.deliveryProviderCompanyId) === String(contract.deliveryProviderCompanyId)),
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

  async refreshShipments(): Promise<void> {
    const order = this.selectedOrder;
    if (!order) return;
    try {
      const fresh = await this.orderService.getById(order.id, order.customerId);
      if (this.selectedOrder?.id !== order.id) return;
      if (fresh?.companyId === order.companyId) {
        this.selectedOrder = fresh;
        this.orders = this.orders.map(item => item.id === fresh.id ? fresh : item);
      }
      await this.loadShipments();
    } catch {
      if (this.selectedOrder?.id === order.id) this.shipmentError = 'Could not refresh the linked shipments.';
    }
  }

  async confirmHandoff(shipment: LinkedShipment, step: HandoffStep): Promise<void> {
    if (!this.selectedOrder || this.saving || this.requestingShipment || this.loadingShipments) return;
    this.saving = true;
    this.actionError = '';
    try {
      await this.handoffs.confirm(shipment, step);
      await this.refreshShipments();
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Could not confirm the handoff.';
    } finally {
      this.saving = false;
    }
  }

  async requestDelivery(): Promise<void> {
    const row = this.shipmentRow;
    if (!row || !this.selectedQuote || this.requestingShipment || this.saving) return;

    this.requestingShipment = true;
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    try {
      await this.deliveryCycle.requestShipment(row, null, null, this.selectedContractId);
      this.shipmentMessage = 'Shipment requested. The provider was notified.';
      this.selectedContractId = '';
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

  /** Badge colours, the same as My Orders: Preparing (confirmed) is amber, Shipped is blue, Delivered is green. */
  statusClass(status: string): string {
    if (status === 'placed' || status === 'confirmed') return 'status-pending';
    if (status === 'cancelled') return 'status-error';
    if (status === 'delivered' || status === 'completed') return 'status-confirmed';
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
