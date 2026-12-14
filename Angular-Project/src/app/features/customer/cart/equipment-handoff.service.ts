import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { DeliveryApiService } from '../../../members/dana/delivery/delivery-api.service';
import { handoffConfirmedBy, handoffRole, pendingEquipmentHandoff } from '../../../members/dana/delivery/delivery-rules';
import type { DeliveryShipment, HandoffShipment, HandoffStep } from '../../../members/dana/delivery/delivery-rules';
import { RentalService } from '../rentals/rental.service';
import { OrderService } from './order.service';

@Injectable({ providedIn: 'root' })
export class EquipmentHandoffService {
  private readonly auth = inject(AuthService);
  private readonly deliveries = inject(DeliveryApiService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);

  async listForCustomer(
    source: 'order' | 'rental', record: { id: string; companyId: string; customerId: string; delivery: { method: string } },
  ): Promise<DeliveryShipment[]> {
    const actor = this.auth.user();
    if (actor?.role !== 'customer' || actor.id !== record.customerId || record.delivery.method !== 'delivery') return [];
    const shipments = source === 'order' ? await this.deliveries.listForOrder(record.id, record.companyId)
      : await this.deliveries.listForRental(record.id, record.companyId);
    if (this.auth.user()?.id !== actor.id) return [];
    return shipments.filter(shipment => String(shipment.customerId) === actor.id && handoffRole(shipment, 'picked_up'));
  }

  waitingLabel(shipment: HandoffShipment): string {
    const step = pendingEquipmentHandoff(shipment);
    if (!step) return '';
    return handoffRole(shipment, step) === 'company' ? 'Awaiting equipment company confirmation' : 'Awaiting customer confirmation';
  }

  action(shipment: HandoffShipment, transactionStatus: string): HandoffStep | null {
    const actor = this.auth.user();
    if (!actor || ['failed', 'cancelled'].includes(shipment.status)) return null;
    const pending = pendingEquipmentHandoff(shipment);
    if (pending && handoffRole(shipment, pending) === actor.role) return pending;

    // A retry may still be needed after a confirmed shipment was saved but its order or rental was not updated.
    if (shipment.legType !== 'delivery') return null;
    if (shipment.status === 'delivered' && handoffConfirmedBy(shipment, 'delivered', actor) &&
        (shipment.orderId ? ['confirmed', 'shipped'].includes(transactionStatus) : transactionStatus === 'approved')) return 'delivered';
    if (shipment.orderId && ['picked_up', 'in_transit'].includes(shipment.status) && transactionStatus === 'confirmed' &&
        handoffConfirmedBy(shipment, 'picked_up', actor)) return 'picked_up';
    return null;
  }

  label(shipment: HandoffShipment, step: HandoffStep): string {
    if (pendingEquipmentHandoff(shipment) !== step) return 'Retry status update';
    if (step === 'delivered') return 'Confirm receipt';
    return shipment.legType === 'return' ? 'Confirm return handover' : 'Confirm handover';
  }

  async confirm(shipment: HandoffShipment, step: HandoffStep): Promise<void> {
    const confirmed = await this.deliveries.confirmHandoff(shipment, step);
    if (!confirmed) throw new Error('This handoff changed or cannot be confirmed by your account. Refresh the shipment.');
    try {
      if (confirmed.orderId) await this.orders.syncCarrierProgress(confirmed);
      if (confirmed.rentalId) await this.rentals.syncCarrierDelivery(confirmed);
    } catch {
      throw new Error('Handoff confirmed. Retry to update the linked order or rental.');
    }
  }
}
