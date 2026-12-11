import { OrderService } from '../../../features/customer/cart/order.service';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { CompanyService } from '../../../core/data/company.service';
import type { DeliveryProgressInput, DeliveryShipment, DeliveryStatus } from './delivery-rules';
import { DeliveryApiService } from './delivery-api.service';
import { shipmentTrackingSteps } from '../../../core/services/tracking-steps';
import type { TrackingStep } from '../../../core/services/tracking-steps';
import { DeliveryTripsService } from '../../../core/integration/delivery-trips.service';
import { cargoOf, predefinedVehicle } from '../../../core/integration/delivery-trips';
import type { FleetVehicle, VehicleMatch } from '../../../core/integration/delivery-trips';

type Row = Record<string, unknown>;
type Tab = 'requests' | 'active' | 'completed' | 'returns';

const IN_PROGRESS: DeliveryStatus[] = ['assigned', 'picked_up', 'in_transit'];
const DONE: DeliveryStatus[] = ['delivered', 'failed', 'cancelled'];
const newestFirst = (a: DeliveryShipment, b: DeliveryShipment) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));

/**
 * Redesigned 2026-12-11 to the approved Delivery Management mockup, then corrected the same day: the pickup time is
 * the supplier's own, chosen when they requested the shipment (DeliveryCycleService.requestShipment()'s new
 * pickupAt parameter) - it is never typed here. This page only displays it, alongside the customer's own requested
 * delivery/return date, and lets the provider confirm the request with the default vehicle (or an additional one if
 * it's busy). A request the supplier sent with no pickup time is explicitly flagged - never guessed, and never
 * acceptable until the supplier adds one. The vehicle assignment and conflict-check logic itself
 * (matchVehicles/busyVehicleIds in core/integration/delivery-trips.ts, DeliveryTripsService.accept/acceptAndAssign)
 * is reused unchanged; the decline reason still opens in its own modal.
 */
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
  private readonly trips = inject(DeliveryTripsService);
  private readonly companies = inject(CompanyService);
  shipments: DeliveryShipment[] = [];
  selectedShipmentId = '';
  tab: Tab = 'requests';
  loading = false;
  busyId = '';
  error = '';
  notice = '';
  note: Record<string, string> = {};
  location: Record<string, string> = {};
  /** supplierCompanyId -> name, resolved once per load() so a card never shows a raw internal id. */
  supplierNames: Record<string, string> = {};

  // ---- Trip requests ----
  pending: Row[] = [];
  vehicle: FleetVehicle | null = null;
  tripBusy = false;
  tripError = '';
  tripMessage = '';
  matches: Record<string, VehicleMatch> = {};
  chosenVehicleId: Record<string, string> = {};
  reasons: Record<string, string> = {};
  declineModalShipment: Row | null = null;

  ngOnInit(): void { void this.load(); }

  get activeDeliveries(): DeliveryShipment[] {
    return this.shipments.filter((s) => s.legType !== 'return' && IN_PROGRESS.includes(s.status)).sort(newestFirst);
  }

  get returnShipments(): DeliveryShipment[] {
    return this.shipments.filter((s) => s.legType === 'return' && IN_PROGRESS.includes(s.status)).sort(newestFirst);
  }

  get completedShipments(): DeliveryShipment[] {
    return this.shipments.filter((s) => DONE.includes(s.status)).sort(newestFirst);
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

  /** The requested date/time label for a shipment's own leg - clear and explicit, never a fabricated date. */
  requestedLabel(legType: unknown): string {
    return legType === 'return' ? 'ui.requested-return' : 'ui.requested-delivery';
  }

  supplierName(id: unknown): string {
    return this.supplierNames[String(id ?? '')] ?? `#${String(id ?? '')}`;
  }

  async load(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.shipments = []; this.error = 'Your delivery-provider account is not linked to a company.'; return; }
    this.loading = true; this.error = '';
    try {
      const [shipments, fleet, rawShipments] = await Promise.all([
        this.deliveriesApi.listForProvider(companyId), this.trips.fleet(), this.trips.shipments(),
      ]);
      this.shipments = shipments;
      this.vehicle = predefinedVehicle(fleet);
      this.pending = rawShipments.filter((s) => s['status'] === 'pending');

      const supplierIds = [...new Set([
        ...this.pending.map((s) => String(s['supplierCompanyId'] ?? '')),
        ...shipments.map((s) => String(s.supplierCompanyId ?? '')),
      ].filter(Boolean))];
      await Promise.all(supplierIds.filter((id) => !this.supplierNames[id]).map(async (id) => {
        const company = await this.companies.getById(id).catch(() => null);
        if (company?.name) this.supplierNames[id] = company.name;
      }));

      // Both dates are already on the shipment - the supplier's own chosen pickup time, and the customer's own
      // requested date - so the default vehicle's availability can be checked immediately for every request.
      await Promise.all(this.pending.filter((s) => this.pickupAt(s)).map((s) => this.findVehicles(s)));
    }
    catch { this.error = 'Could not load delivery requests. Check the deliveries API and try again.'; }
    finally { this.loading = false; }
  }

  // ---- Trip requests: accept (with the predefined vehicle, or an additional one if it's busy) or decline ----

  id(s: Row): string { return String(s['id']); }
  cargo(s: Row) { return cargoOf(s); }
  /** The customer's own requested date for this leg (buildShipment() copies it to estimatedDeliveryAt), or null - never fabricated. */
  requestedAt(s: Row): string | null { return (s['estimatedDeliveryAt'] as string | null | undefined) ?? null; }
  /** The supplier's own chosen pickup time, set when they requested the shipment - null when they haven't added one yet. */
  pickupAt(s: Row): string | null { return (s['requestedPickupAt'] as string | null | undefined) ?? null; }

  openDeclineModal(s: Row): void {
    this.tripError = '';
    this.tripMessage = '';
    this.declineModalShipment = s;
  }

  closeDeclineModal(): void {
    if (!this.tripBusy) this.declineModalShipment = null;
  }

  defaultAvailable(s: Row): boolean {
    const id = this.vehicle?.id;
    return !!id && (this.matches[this.id(s)]?.candidates.some((v) => v.id === id) ?? false);
  }

  otherCandidates(s: Row): FleetVehicle[] {
    const id = this.vehicle?.id;
    return (this.matches[this.id(s)]?.candidates ?? []).filter((v) => v.id !== id);
  }

  /** Can "Accept & Assign" run as one click: a vehicle is configured, the supplier added a pickup time, and some vehicle is free for it. */
  readyToAccept(s: Row): boolean {
    return !!this.vehicle && !!this.pickupAt(s) && !!(this.matches[this.id(s)]?.candidates.length);
  }

  /** Why no vehicle is free for the supplier's requested pickup time, once a match has been checked - never guessed. */
  matchReason(s: Row): string {
    return this.matches[this.id(s)]?.reason ?? '';
  }

  /**
   * One compact warning per card for missing scheduling information, picking the single most relevant reason -
   * never several stacked messages saying the same thing. A scheduling *conflict* (info present, no vehicle free
   * for it) is a different case and keeps its own small message next to the vehicle, not duplicated here.
   */
  cardWarning(s: Row): string {
    if (!this.vehicle) return 'ui.trip-no-fleet';
    if (!this.pickupAt(s)) return 'ui.pickup-missing-flag';
    return '';
  }

  async findVehicles(s: Row): Promise<void> {
    try {
      const m = await this.trips.match(s);
      this.matches[this.id(s)] = m;
      const defaultId = this.vehicle?.id;
      const defaultFree = !!defaultId && m.candidates.some((v) => v.id === defaultId);
      this.chosenVehicleId[this.id(s)] = defaultFree ? defaultId! : (m.candidates.find((v) => v.id !== defaultId)?.id ?? '');
    } catch (e) {
      this.tripError = e instanceof Error ? e.message : 'The vehicle could not be checked.';
    }
  }

  private async runTrip(action: () => Promise<unknown>, done: string): Promise<void> {
    if (this.tripBusy) return;
    this.tripBusy = true;
    this.tripError = '';
    this.tripMessage = '';
    try {
      await action();
      this.tripMessage = done;
      this.declineModalShipment = null;
      await this.load();
    } catch (e) {
      this.tripError = e instanceof Error ? e.message : 'The change could not be saved.';
    } finally {
      this.tripBusy = false;
    }
  }

  acceptAndAssign(s: Row): Promise<void> {
    return this.runTrip(() => this.trips.acceptAndAssign(this.id(s), this.chosenVehicleId[this.id(s)] ?? ''), 'Trip accepted and assigned. The supplier was notified.');
  }

  declineRequest(s: Row): Promise<void> {
    return this.runTrip(() => this.trips.decline(this.id(s), this.reasons[this.id(s)] ?? ''), 'Trip declined. The supplier was notified.');
  }

  /** 'pending' is answered in the Trip Requests tab, never here. */
  nextStatus(shipment: DeliveryShipment): DeliveryStatus | null {
    return shipment.status === 'assigned' ? 'picked_up'
      : shipment.status === 'picked_up' ? 'in_transit'
        : shipment.status === 'in_transit' ? 'delivered' : null;
  }

  actionLabel(status: DeliveryStatus | null): string {
    return status === 'picked_up' ? 'Confirm pickup'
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
    this.busyId = shipment.id; this.error = ''; this.notice = '';
    try {
      const saved = await this.deliveriesApi.updateProgress(shipment, companyId, input);
      if (!saved) { this.error = 'This shipment changed or the update is not allowed. It will reload automatically.'; await this.load(); return; }
      this.note[saved.id] = '';
      this.location[saved.id] = '';
      this.notice = `${saved.shipmentNumber} updated to ${this.statusLabel(saved.status)}.`;
      try {
        await this.orders.syncCarrierProgress(saved);
      } catch {
        this.error = 'Shipment saved. The linked order could not be updated automatically.';
      }
      await this.load();
    } catch { this.error = 'Could not save the delivery update. No status change was confirmed.'; }
    finally { this.busyId = ''; }
  }

  reportException(shipment: DeliveryShipment): Promise<void> { return this.progress(shipment, 'failed'); }
}
