import { OrderService } from '../../../features/customer/cart/order.service';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import type { DeliveryProgressInput, DeliveryShipment, DeliveryStatus, DeliveryDriver, DeliveryVehicle } from './delivery-rules';
import { DeliveryApiService } from './delivery-api.service';
import { shipmentTrackingSteps } from '../../../core/services/tracking-steps';
import type { TrackingStep } from '../../../core/services/tracking-steps';

interface AssignmentDraft { type: string; plateNumber: string; model: string; color: string; driverName: string; driverPhone: string; }

@Component({
  selector: 'app-dana-delivery-management',
  standalone: false,
  templateUrl: './delivery-management.component.html',
  styleUrls: ['./delivery-management.component.css'],
})
export class DanaDeliveryManagementComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly deliveriesApi = inject(DeliveryApiService);
  private readonly orders = inject(OrderService);
  shipments: DeliveryShipment[] = [];
  selectedShipmentId = '';
  filter: DeliveryStatus | 'all' = 'all';
  loading = false;
  busyId = '';
  error = '';
  notice = '';
  note: Record<string, string> = {};
  location: Record<string, string> = {};
  assignment: Record<string, AssignmentDraft> = {};
  readonly statuses: DeliveryStatus[] = ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled'];

  ngOnInit(): void { void this.load(); }

  get filtered(): DeliveryShipment[] {
    return this.shipments.filter((item) => this.filter === 'all' || item.status === this.filter);
  }

  get selectedShipment(): DeliveryShipment | undefined {
    return this.shipments.find(shipment => shipment.id === this.selectedShipmentId);
  }

  openDetails(shipment: DeliveryShipment): void {
    this.error = '';
    this.notice = '';
    this.selectedShipmentId = shipment.id;
  }

  closeDetails(): void {
    if (!this.busyId) this.selectedShipmentId = '';
  }

  async load(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.shipments = []; this.error = 'Your delivery-provider account is not linked to a company.'; return; }
    this.loading = true; this.error = '';
    try { this.shipments = await this.deliveriesApi.listForProvider(companyId); }
    catch { this.error = 'Could not load delivery requests. Check the deliveries API and try again.'; }
    finally { this.loading = false; }
  }

  assignmentFor(shipment: DeliveryShipment): AssignmentDraft {
    return this.assignment[shipment.id] ??= { type: '', plateNumber: '', model: '', color: '', driverName: '', driverPhone: '' };
  }

  nextStatus(shipment: DeliveryShipment): DeliveryStatus | null {
    return shipment.status === 'pending' ? 'assigned'
      : shipment.status === 'assigned' ? 'picked_up'
        : shipment.status === 'picked_up' ? 'in_transit'
          : shipment.status === 'in_transit' ? 'delivered' : null;
  }

  actionLabel(status: DeliveryStatus | null): string {
    return status === 'assigned' ? 'Accept and assign driver'
      : status === 'picked_up' ? 'Confirm pickup'
        : status === 'in_transit' ? 'Mark in transit'
          : status === 'delivered' ? 'Confirm delivery' : '';
  }

  legLabel(shipment: DeliveryShipment): string { return shipment.legType === 'return' ? 'Rental return collection' : 'Order delivery'; }
  trackingStepsOf(shipment: DeliveryShipment): TrackingStep[] { return shipmentTrackingSteps(shipment); }
  hasAmbiguousSource(shipment: DeliveryShipment): boolean { return !!shipment.orderId && !!shipment.rentalId && !shipment.sourceType; }
  statusLabel(status: string): string { return status.replaceAll('_', ' '); }

  async progress(shipment: DeliveryShipment, status: DeliveryStatus): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId || this.busyId) return;
    const note = (this.note[shipment.id] ?? '').trim();
    if (!note) { this.error = 'Add an update note before confirming this step.'; return; }
    const input: DeliveryProgressInput = { status, note, location: (this.location[shipment.id] ?? '').trim() };
    if (status === 'assigned') {
      const draft = this.assignmentFor(shipment);
      const vehicle: DeliveryVehicle = { type: draft.type.trim(), plateNumber: draft.plateNumber.trim(), model: draft.model.trim(), color: draft.color.trim() };
      const driver: DeliveryDriver = { name: draft.driverName.trim(), phone: draft.driverPhone.trim() };
      input.vehicle = vehicle; input.driver = driver;
    }
    this.busyId = shipment.id; this.error = ''; this.notice = '';
    try {
      const saved = await this.deliveriesApi.updateProgress(shipment, companyId, input);
      if (!saved) { this.error = 'This shipment changed or the update is not allowed. Refresh and review it again.'; return; }
      this.shipments = this.shipments.map((item) => item.id === saved.id ? saved : item);
      this.note[saved.id] = '';
      this.location[saved.id] = '';
      this.notice = `${saved.shipmentNumber} updated to ${this.statusLabel(saved.status)}.`;
      try {
        await this.orders.syncCarrierProgress(saved);
      } catch {
        this.error = 'Shipment saved. The linked order could not be updated. Refresh the order to review it.';
      }
    } catch { this.error = 'Could not save the delivery update. No status change was confirmed.'; }
    finally { this.busyId = ''; }
  }

  reportException(shipment: DeliveryShipment): Promise<void> { return this.progress(shipment, 'failed'); }
}
