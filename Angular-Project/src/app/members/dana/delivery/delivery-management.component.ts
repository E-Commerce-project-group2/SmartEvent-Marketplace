import { RentalService } from '../../../features/customer/rentals/rental.service';
import { OrderService } from '../../../features/customer/cart/order.service';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { deliveryAssignmentProblem, productPickupProblem, salePickupWindow, serviceBookingPickupProblem } from './delivery-rules';
import type { DeliveryProgressInput, DeliveryShipment, DeliveryStatus, DeliveryDriver, DeliveryVehicle } from './delivery-rules';
import { DeliveryApiService } from './delivery-api.service';
import { BookingService } from '../../../core/services/booking.service';
import type { BookingRecord } from '../../../core/models/booking.model';
import { shipmentTrackingSteps } from '../../../core/services/tracking-steps';
import type { TrackingStep } from '../../../core/services/tracking-steps';
import { environment } from '../../../../environments/environment';

interface AssignmentDraft { type: string; plateNumber: string; model: string; color: string; driverName: string; driverPhone: string; pickup: string; }

@Component({
  selector: 'app-dana-delivery-management',
  standalone: false,
  templateUrl: './delivery-management.component.html',
  styleUrls: ['./delivery-management.component.css', '../../../features/service-provider/provider-pages-theme.css', '../../../features/service-provider/provider-headings-theme.css'],
})
export class DanaDeliveryManagementComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly deliveriesApi = inject(DeliveryApiService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);
  shipments: DeliveryShipment[] = [];
  bookingDetails: Record<string, BookingRecord | null> = {};
  selectedShipmentId = '';
  loadingBookingId = '';
  rentalPickupDay = '';
  preferredPickup = '';
  loadingPickupDay = false;
  filter: DeliveryStatus | 'all' = 'all';
  /** Shipment type filter: a product sale, a rental or a service booking (approved by Dana). */
  typeFilter: 'all' | 'order' | 'rental' | 'booking' = 'all';
  /** Text typed in the search box (shipment number). */
  searchText = '';
  loading = false;
  busyId = '';
  error = '';
  notice = '';
  note: Record<string, string> = {};
  location: Record<string, string> = {};
  assignment: Record<string, AssignmentDraft> = {};
  private readonly simulatedClock: Record<string, number> = {};
  readonly presentationSimulationAvailable = !environment.production;
  readonly statuses: DeliveryStatus[] = ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled'];

  ngOnInit(): void { void this.load(); }

  /** The shipments that match the status, the type AND the search text. */
  get filtered(): DeliveryShipment[] {
    const search = this.searchText.trim().toLowerCase();

    return this.shipments.filter((item) => {
      if (this.filter !== 'all' && item.status !== this.filter) return false;
      if (this.typeFilter !== 'all' && this.shipmentType(item) !== this.typeFilter) return false;
      if (!search) return true;
      return item.shipmentNumber.toLowerCase().includes(search);
    });
  }

  /** What the shipment carries: 'order' (product sale), 'rental' or 'booking' (service). '' when it cannot be told. */
  shipmentType(shipment: DeliveryShipment): 'order' | 'rental' | 'booking' | '' {
    if (shipment.sourceType) return shipment.sourceType;
    // older shipments have no sourceType: use the id they are linked to
    if (shipment.bookingId) return 'booking';
    if (this.hasAmbiguousSource(shipment)) return '';
    if (shipment.rentalId) return 'rental';
    if (shipment.orderId) return 'order';
    return '';
  }

  /** True when the search box or one of the filters is in use. */
  get hasFilters(): boolean {
    return this.searchText.trim() !== '' || this.filter !== 'all' || this.typeFilter !== 'all';
  }

  clearFilters(): void {
    this.searchText = '';
    this.filter = 'all';
    this.typeFilter = 'all';
  }

  /** When the shipment was created: createdAt, or the first tracking entry for older shipments. */
  private createdTime(shipment: DeliveryShipment): number {
    const time = Date.parse(shipment.createdAt ?? shipment.trackingHistory[0]?.at ?? '');
    return Number.isFinite(time) ? time : 0;
  }

  get selectedShipment(): DeliveryShipment | undefined {
    return this.shipments.find(shipment => shipment.id === this.selectedShipmentId);
  }

  openDetails(shipment: DeliveryShipment): void {
    this.error = '';
    this.notice = '';
    this.selectedShipmentId = shipment.id;
    this.rentalPickupDay = '';
    this.preferredPickup = '';
    this.loadingPickupDay = false;
    if (shipment.sourceType === 'booking' && shipment.bookingId) void this.loadBookingDetails(shipment);
    if (shipment.status === 'pending' && shipment.rentalId) void this.loadPickupDay(shipment);
    if (shipment.status === 'delivered' && shipment.rentalId && shipment.legType === 'delivery') {
      void this.syncRentalDelivery(shipment);
    }
  }

  private async loadBookingDetails(shipment: DeliveryShipment): Promise<void> {
    this.loadingBookingId = shipment.id;
    try {
      const booking = await this.bookings.getById(String(shipment.bookingId));
      if (this.selectedShipmentId !== shipment.id) return;
      if (!booking || booking.serviceType === 'venue' || String(booking.companyId) !== String(shipment.supplierCompanyId)) {
        this.bookingDetails[shipment.id] = null;
        this.error = 'The linked service booking could not be verified. Refresh before updating this shipment.';
        return;
      }
      this.bookingDetails[shipment.id] = booking;
    } catch {
      if (this.selectedShipmentId === shipment.id) {
        this.bookingDetails[shipment.id] = null;
        this.error = 'Could not load the linked service booking. Refresh before updating this shipment.';
      }
    } finally {
      if (this.loadingBookingId === shipment.id) this.loadingBookingId = '';
    }
  }

  bookingFor(shipment: DeliveryShipment): BookingRecord | null {
    return this.bookingDetails[shipment.id] ?? null;
  }

  formatTime(value: string): string {
    const [hoursText, minutes] = value.split(':');
    const hours = Number(hoursText);
    if (!Number.isInteger(hours) || hours < 0 || hours > 23 || !minutes) return value;
    return `${hours % 12 || 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`;
  }


  private async rentalSchedule(shipment: DeliveryShipment): Promise<{ day: string; preferred: string }> {
    if (!shipment.rentalId || !shipment.customerId || this.hasAmbiguousSource(shipment)) return { day: '', preferred: '' };
    const rental = await this.rentals.getById(String(shipment.rentalId), String(shipment.customerId));
    if (!rental || String(rental.companyId) !== String(shipment.supplierCompanyId)) return { day: '', preferred: '' };
    const returning = shipment.legType === 'return';
    const preferred = returning ? rental.earlyReturnRequest?.pickupAt ?? '' : '';
    const day = returning ? rental.delivery.returnDate ?? rental.period.endDate : rental.delivery.deliveryDate ?? rental.period.startDate;
    return { day: day.slice(0, 10), preferred };
  }

  private async loadPickupDay(shipment: DeliveryShipment): Promise<void> {
    this.loadingPickupDay = true;
    try {
      const schedule = await this.rentalSchedule(shipment);
      if (this.selectedShipmentId !== shipment.id) return;
      this.rentalPickupDay = schedule.day;
      this.preferredPickup = schedule.preferred;
    } catch {
      if (this.selectedShipmentId === shipment.id) this.error = 'Could not load the rental pickup day.';
    } finally {
      if (this.selectedShipmentId === shipment.id) this.loadingPickupDay = false;
    }
  }

  closeDetails(): void {
    if (!this.busyId) this.selectedShipmentId = '';
  }

  async load(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.shipments = []; this.error = 'Your delivery-provider account is not linked to a company.'; return; }
    this.loading = true; this.error = '';
    try {
      const list = await this.deliveriesApi.listForProvider(companyId);
      // newest shipment first
      this.shipments = [...list].sort((a, b) => this.createdTime(b) - this.createdTime(a));
    }
    catch { this.error = 'Could not load delivery requests. Check the deliveries API and try again.'; }
    finally { this.loading = false; }
  }

  assignmentFor(shipment: DeliveryShipment): AssignmentDraft {
    return this.assignment[shipment.id] ??= { type: '', plateNumber: '', model: '', color: '', driverName: '', driverPhone: '', pickup: '' };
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

  legLabel(shipment: DeliveryShipment): string {
    if (shipment.sourceType === 'booking') return shipment.legType === 'return' ? 'Service equipment return collection' : 'Service booking delivery';
    return shipment.legType === 'return' ? 'Rental return collection' : 'Order delivery';
  }
  salePickupEarliest(shipment: DeliveryShipment): string | null {
    const window = salePickupWindow(shipment);
    if (!window) return null;
    const earliest = Math.max(window.from, Date.now() + 1);
    const nextMinute = Math.ceil(earliest / 60_000) * 60_000;
    return new Date(nextMinute + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  }

  salePickupDeadline(shipment: DeliveryShipment): string | null {
    const window = salePickupWindow(shipment);
    if (!window) return null;
    return new Date(window.until + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  }

  trackingStepsOf(shipment: DeliveryShipment): TrackingStep[] { return shipmentTrackingSteps(shipment); }
  hasAmbiguousSource(shipment: DeliveryShipment): boolean { return !!shipment.orderId && !!shipment.rentalId && !shipment.sourceType; }
  statusLabel(status: string): string { return status.replaceAll('_', ' '); }

  canSimulateScheduledPickup(shipment: DeliveryShipment): boolean {
    const scheduled = Date.parse(shipment.scheduledPickupAt ?? '');
    const serviceReturn = shipment.sourceType === 'booking' && shipment.legType === 'return';
    // Rental shipments (delivery and return) wait for a fixed pickup day, so they can be simulated too (approved by Dana)
    const rentalLeg = this.shipmentType(shipment) === 'rental';
    return this.presentationSimulationAvailable && (serviceReturn || rentalLeg) && shipment.status === 'assigned'
      && Number.isFinite(scheduled) && scheduled > Date.now() && this.simulatedClock[shipment.id] === undefined;
  }

  simulateScheduledPickup(shipment: DeliveryShipment): void {
    if (!this.canSimulateScheduledPickup(shipment)) return;
    const scheduled = Date.parse(shipment.scheduledPickupAt ?? '');
    this.simulatedClock[shipment.id] = Math.max(Date.now(), scheduled);
    this.error = '';
    this.notice = 'Presentation simulation active for this shipment. The saved appointment time was not changed.';
  }

  demoTime(shipment: DeliveryShipment): number | null {
    return this.simulatedClock[shipment.id] ?? null;
  }

  private currentTimeFor(shipment: DeliveryShipment): number {
    return Math.max(Date.now(), this.simulatedClock[shipment.id] ?? 0);
  }

  private async syncRentalDelivery(shipment: DeliveryShipment): Promise<void> {
    try {
      await this.rentals.syncCarrierDelivery(shipment);
    } catch {
      if (this.selectedShipmentId === shipment.id) {
        this.error = 'Delivery was confirmed, but the rental could not be updated. Reopen the shipment to retry.';
      }
    }
  }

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
      const problem = deliveryAssignmentProblem(vehicle, driver);
      if (problem) { this.error = problem; return; }
      input.vehicle = vehicle; input.driver = driver;
    }
    this.busyId = shipment.id; this.error = ''; this.notice = '';
    try {
      if (shipment.sourceType === 'booking') {
        const booking = await this.bookings.getById(String(shipment.bookingId));
        const allowedStatus = booking && (booking.status === 'confirmed' || (shipment.legType === 'return' && booking.status === 'completed'));
        if (!booking || String(booking.companyId) !== String(shipment.supplierCompanyId) || !allowedStatus) {
          this.error = 'The service booking is no longer active. Refresh and check its status before updating delivery.';
          return;
        }
        if (status !== 'failed') {
          const proposedPickup = status === 'assigned' && shipment.legType === 'delivery' ? this.assignmentFor(shipment).pickup : '';
          const scheduleProblem = serviceBookingPickupProblem(shipment, booking.schedule, proposedPickup, status, this.currentTimeFor(shipment));
          if (scheduleProblem) { this.error = scheduleProblem; return; }
          if (proposedPickup) input.scheduledPickupAt = new Date(Date.parse(`${proposedPickup}:00+03:00`)).toISOString();
        }
      }
      // Product shipments (sale or rental): no pickup before the planned time (approved by Dana; services are unchanged)
      if (status === 'picked_up' && shipment.sourceType !== 'booking') {
        // a rental return may start from the customer's early return time
        const earlyReturn = shipment.rentalId && shipment.legType === 'return' ? (await this.rentalSchedule(shipment)).preferred : '';
        const pickupProblem = productPickupProblem(shipment, status, this.currentTimeFor(shipment), earlyReturn);
        if (pickupProblem) { this.error = pickupProblem; return; }
      }
      if (status === 'assigned' && shipment.sourceType !== 'booking') {
        const draft = this.assignmentFor(shipment);
        let pickup = draft.pickup;
        if (shipment.rentalId) {
          const schedule = await this.rentalSchedule(shipment);
          const shownDay = this.preferredPickup ? this.preferredPickup.slice(0, 10) : this.rentalPickupDay;
          const currentDay = schedule.preferred ? schedule.preferred.slice(0, 10) : schedule.day;
          if (!currentDay || currentDay !== shownDay) {
            await this.loadPickupDay(shipment);
            this.error = 'The rental pickup day is unavailable or changed. Review the pickup schedule.';
            return;
          }
          pickup = `${currentDay}T${draft.pickup}`;
        }
        const time = Date.parse(pickup + ':00+03:00');
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(pickup) || !Number.isFinite(time) || time <= Date.now()) {
          this.error = 'Choose a future pickup time before accepting the shipment.';
          return;
        }
        if (!shipment.rentalId && shipment.orderId) {
          const window = salePickupWindow(shipment);
          if (!window || time < window.from || time > window.until) {
            this.error = 'Choose a pickup time within 3 days of the supplier sending the shipment request.';
            return;
          }
        }
        input.scheduledPickupAt = new Date(time).toISOString();
      }
      const recordedAt = new Date(this.currentTimeFor(shipment)).toISOString();
      const saved = await this.deliveriesApi.updateProgress(shipment, companyId, input, recordedAt);
      if (!saved) { this.error = 'This shipment changed or the update is not allowed. Refresh and review it again.'; return; }
      this.shipments = this.shipments.map((item) => item.id === saved.id ? saved : item);
      if (this.simulatedClock[saved.id] !== undefined) {
        if (saved.status === 'delivered' || saved.status === 'failed' || saved.status === 'cancelled') delete this.simulatedClock[saved.id];
        else this.simulatedClock[saved.id] = Math.max(Date.now(), this.simulatedClock[saved.id] + 60_000);
      }
      this.note[saved.id] = '';
      this.location[saved.id] = '';
      this.notice = `${saved.shipmentNumber} updated to ${this.statusLabel(saved.status)}.`;
      try {
        if (saved.rentalId) await this.syncRentalDelivery(saved);
        else if (saved.orderId) await this.orders.syncCarrierProgress(saved);
      } catch {
        this.error = 'Shipment saved. The linked order could not be updated. Refresh the order to review it.';
      }
    } catch { this.error = 'Could not save the delivery update. No status change was confirmed.'; }
    finally { this.busyId = ''; }
  }

  reportException(shipment: DeliveryShipment): Promise<void> { return this.progress(shipment, 'failed'); }
}
