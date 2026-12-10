import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { DeliveryApiService } from '../../members/dana/delivery/delivery-api.service';
import { normalizeDeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { UserService } from '../data/user.service';
import { DELIVERIES_URL, DeliveryCycleService } from './delivery-cycle.service';
import {
  acceptProblem, applyReplan, buildReplan, buildSettlement, buildTrip, buildVehicle, declineProblem, matchVehicles, normalizeVehicle,
  pickupProblem, replanProblem, replanResponseProblem, settlementStatement, vehicleProblems,
} from './delivery-trips';
import type { FleetVehicle, Replan, SettlementStatement, TripReservation, VehicleDraft, VehicleMatch } from './delivery-trips';

type Row = Record<string, unknown>;

/**
 * Delivery provider trips, fleet, replans and mock settlements (DFD SP57, SP61, SP62, SP67, SP68 / ED06).
 * Every write re-reads the record first. MockAPI has no server rules or transactions: these checks run in the browser only.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryTripsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly users = inject(UserService);
  private readonly notifications = inject(NotificationService);
  private readonly cycle = inject(DeliveryCycleService);
  private readonly rentals = inject(RentalService);
  private readonly dana = inject(DeliveryApiService);

  /** The signed-in Delivery provider's company id. The category is checked against the API, never assumed. */
  async providerId(): Promise<string> {
    const u = this.auth.user();
    if (!u || u.role !== 'service_provider' || !u.companyId) throw new Error('Only a delivery provider can manage trips.');
    const [me, deliveryId] = await Promise.all([this.companies.getById(String(u.companyId)), this.cycle.deliveryCategoryId()]);
    if (!me || !deliveryId || String(me.serviceCategoryId) !== String(deliveryId)) throw new Error('Only a delivery provider can manage trips.');
    return String(u.companyId);
  }

  private async rows(params: Record<string, string>): Promise<Row[]> {
    const rows = await firstValueFrom(this.http.get<unknown>(DELIVERIES_URL, { params })).catch((e: { status?: number }) => {
      if (e?.status === 404) return []; // MockAPI answers 404 when a filter matches nothing
      throw e;
    });
    if (!Array.isArray(rows)) throw new Error('The deliveries resource returned an unexpected answer.');
    return rows as Row[];
  }

  private async one(id: string): Promise<Row> {
    const row = await firstValueFrom(this.http.get<Row>(`${DELIVERIES_URL}/${encodeURIComponent(id)}`));
    if (!row?.['id']) throw new Error('The shipment could not be read. Refresh and try again.');
    return row;
  }

  private put(id: string, patch: Row): Promise<unknown> {
    return firstValueFrom(this.http.put(`${DELIVERIES_URL}/${encodeURIComponent(id)}`, patch));
  }

  private async notifyCompany(companyId: unknown, title: string, message: string, link: string): Promise<void> {
    const company = await this.companies.getById(String(companyId ?? '')).catch(() => null);
    if (company?.ownerUserId) await this.notifications.notifyUser(company.ownerUserId, 'delivery_due', title, message, link).catch(() => false);
  }

  private async notifyAdmins(title: string, message: string): Promise<void> {
    const admins = (await this.users.list().catch(() => [])).filter((u) => u.role === 'admin');
    await Promise.all(admins.map((a) => this.notifications.notifyUser(a.id, 'delivery_due', title, message, '/dashboard/admin/delivery').catch(() => false)));
  }

  private supplierLink(s: Row): string {
    return s['sourceType'] === 'booking' ? '/dashboard/service-provider/delivery' : '/dashboard/company/delivery';
  }

  // ---- fleet (SP57) ----------------------------------------------------------------------------------------------------

  async fleet(): Promise<FleetVehicle[]> {
    const me = await this.providerId();
    return (await this.rows({ recordType: 'vehicle', deliveryProviderCompanyId: me })).map(normalizeVehicle)
      .filter((v): v is FleetVehicle => !!v && v.deliveryProviderCompanyId === me);
  }

  async addVehicle(draft: VehicleDraft): Promise<void> {
    const me = await this.providerId();
    const problems = vehicleProblems(draft, await this.fleet());
    if (problems.length) throw new Error(problems[0]);
    await firstValueFrom(this.http.post(DELIVERIES_URL, buildVehicle(draft, me, new Date().toISOString())));
  }

  async setVehicleActive(vehicle: FleetVehicle, active: boolean): Promise<void> {
    const me = await this.providerId();
    const fresh = normalizeVehicle(await this.one(vehicle.id));
    if (!fresh || fresh.deliveryProviderCompanyId !== me) throw new Error('This vehicle is not in your fleet.');
    await this.put(vehicle.id, { active });
  }

  // ---- trips (SP61, SP62) ----------------------------------------------------------------------------------------------

  /** Raw shipment rows of this provider: the trip, cargo and replan fields are not part of the normalized shipment. */
  async shipments(): Promise<Row[]> {
    const me = await this.providerId();
    return (await this.rows({ recordType: 'shipment', deliveryProviderCompanyId: me }))
      .filter((s) => String(s['deliveryProviderCompanyId']) === me && !!normalizeDeliveryShipment(s))
      .sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
  }

  isRentalTrip(shipment: Row): boolean {
    return shipment['sourceType'] === 'rental' ||
      (!shipment['sourceType'] && !!shipment['rentalId'] && !shipment['orderId'] && !shipment['bookingId']);
  }

  async rentalPickupDay(shipment: Row): Promise<string> {
    if (!this.isRentalTrip(shipment) || !shipment['rentalId'] || !shipment['customerId']) return '';
    const rental = await this.rentals.getById(String(shipment['rentalId']), String(shipment['customerId']));
    if (!rental || String(rental.companyId) !== String(shipment['supplierCompanyId'])) return '';
    const date = shipment['legType'] === 'return'
      ? rental.delivery.returnDate ?? rental.period.endDate
      : rental.delivery.deliveryDate ?? rental.period.startDate;
    return /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : '';
  }

  async match(shipment: Row, pickupAt: string): Promise<VehicleMatch> {
    const [fleet, shipments] = await Promise.all([this.fleet(), this.shipments()]);
    return matchVehicles(shipment, fleet, shipments, pickupAt);
  }

  async accept(shipmentId: string, vehicleId: string, pickupAt: string): Promise<void> {
    const me = await this.providerId();
    const now = new Date();
    const timeProblem = pickupProblem(pickupAt, now);
    if (timeProblem) throw new Error(timeProblem);
    const [fresh, fleet, shipments] = await Promise.all([this.one(shipmentId), this.fleet(), this.shipments()]);
    if (String(fresh['deliveryProviderCompanyId']) !== me) throw new Error('This shipment is not assigned to your company.');
    if (this.isRentalTrip(fresh)) {
      const day = await this.rentalPickupDay(fresh);
      if (!day) throw new Error('The rental schedule is unavailable. Refresh and try again.');
      const pickupDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date(pickupAt));
      if (pickupDay !== day) throw new Error('Choose a pickup time on the scheduled rental day.');
    }
    const vehicle = fleet.find((v) => v.id === vehicleId) ?? null;
    const problem = acceptProblem(fresh, me, vehicle, matchVehicles(fresh, fleet, shipments, pickupAt));
    if (problem) throw new Error(problem);
    const trip = buildTrip(vehicle!, pickupAt, now.toISOString());
    await this.put(shipmentId, { trip, scheduledPickupAt: trip.scheduledPickupAt, updatedAt: now.toISOString() });
    await this.notifyCompany(fresh['supplierCompanyId'], 'Trip accepted', `${fresh['shipmentNumber']}: pickup planned for ${trip.scheduledPickupAt.slice(0, 16).replace('T', ' ')}.`, this.supplierLink(fresh));
  }

  async decline(shipmentId: string, reason: string): Promise<void> {
    const me = await this.providerId();
    const fresh = await this.one(shipmentId);
    const problem = declineProblem(fresh, me, reason);
    if (problem) throw new Error(problem);
    const normalized = normalizeDeliveryShipment(fresh);
    // Dana's progress rule moves pending -> failed with the note; the supplier can then request the leg again
    const saved = normalized && (await this.dana.updateProgress(normalized, me, { status: 'failed', note: `Declined by the delivery provider: ${reason.trim()}` }));
    if (!saved) throw new Error('The shipment changed meanwhile. Refresh and try again.');
    await this.put(shipmentId, { tripDecision: { decision: 'declined', reason: reason.trim(), at: new Date().toISOString() } });
    await this.notifyCompany(fresh['supplierCompanyId'], 'Trip declined', `${fresh['shipmentNumber']}: ${reason.trim()} Request the leg again with another active contract.`, this.supplierLink(fresh));
  }

  /** After acceptance: the reserved fleet vehicle and a driver move the shipment to "assigned" (Dana's progress rule). */
  async assignDriver(shipmentId: string, driverName: string, driverPhone: string): Promise<void> {
    const me = await this.providerId();
    if (!driverName.trim() || !driverPhone.trim()) throw new Error('Enter the driver name and phone.');
    const [fresh, fleet] = await Promise.all([this.one(shipmentId), this.fleet()]);
    const trip = fresh['trip'] as TripReservation | undefined;
    const vehicle = trip && fleet.find((v) => v.id === trip.vehicleId);
    if (!trip || !vehicle) throw new Error('Accept the trip with a fleet vehicle first.');
    const normalized = normalizeDeliveryShipment(fresh);
    const saved = normalized && (await this.dana.updateProgress(normalized, me, {
      status: 'assigned', note: `Driver ${driverName.trim()} with ${vehicle.plateNumber}.`,
      vehicle: { type: vehicle.type, plateNumber: vehicle.plateNumber, model: vehicle.model, color: vehicle.color || '-' },
      driver: { name: driverName.trim(), phone: driverPhone.trim() },
    }));
    if (!saved) throw new Error('The shipment changed meanwhile. Refresh and try again.');
  }

  // ---- replan (SP67) ---------------------------------------------------------------------------------------------------

  async proposeReplan(shipmentId: string, newEta: string, vehicleId: string | null, note: string): Promise<'applied' | 'awaiting-customer'> {
    const me = await this.providerId();
    const now = new Date();
    const [fresh, fleet] = await Promise.all([this.one(shipmentId), this.fleet()]);
    const problem = replanProblem(fresh, me, newEta, note, now);
    if (problem) throw new Error(problem);
    if (vehicleId && !fleet.some((v) => v.id === vehicleId && v.active)) throw new Error('Choose a vehicle from your fleet.');
    const replan = buildReplan(fresh, newEta, vehicleId, note, now.toISOString());
    if (!replan.material) {
      await this.put(shipmentId, applyReplan(fresh, replan, me, now.toISOString()));
      await this.notifyCompany(fresh['supplierCompanyId'], 'Delivery replanned', `${fresh['shipmentNumber']}: ${replan.note}`, this.supplierLink(fresh));
      return 'applied';
    }
    await this.put(shipmentId, { replan, updatedAt: now.toISOString() });
    if (fresh['customerId']) {
      await this.notifications.notifyUser(String(fresh['customerId']), 'delivery_due', 'Delivery change needs your answer',
        `${fresh['shipmentNumber']}: new delivery time ${replan.newEta.slice(0, 16).replace('T', ' ')}. ${replan.note}`, `/delivery-changes/${shipmentId}`).catch(() => false);
    }
    return 'awaiting-customer';
  }

  /** No alternative: the provider hands the problem to the admin. The exception stays open. */
  async escalate(shipmentId: string, note: string): Promise<void> {
    const me = await this.providerId();
    const fresh = await this.one(shipmentId);
    if (String(fresh['deliveryProviderCompanyId']) !== me) throw new Error('This shipment is not assigned to your company.');
    if (!note.trim()) throw new Error('Explain why there is no alternative.');
    const exception = fresh['exception'] as Row | undefined;
    if (!exception?.['reason'] || exception['resolved'] === true) throw new Error('This shipment has no open exception.');
    await this.put(shipmentId, { exception: { ...exception, escalated: true, escalationNote: note.trim(), escalatedAt: new Date().toISOString() } });
    await this.notifyAdmins('Delivery escalated', `${fresh['shipmentNumber']}: ${note.trim()}`);
  }

  // ---- customer answer (SP67 "Customer approves material changes") ------------------------------------------------------

  async forCustomer(shipmentId: string): Promise<Row> {
    const me = this.auth.user();
    if (!me) throw new Error('Sign in to answer this delivery change.');
    const fresh = await this.one(shipmentId);
    if (String(fresh['customerId'] ?? '') !== String(me.id)) throw new Error('This delivery does not belong to your account.');
    return fresh;
  }

  async customerRespond(shipmentId: string, approve: boolean): Promise<void> {
    const me = this.auth.user();
    if (!me) throw new Error('Sign in to answer this delivery change.');
    const fresh = await this.one(shipmentId);
    const problem = replanResponseProblem(fresh, String(me.id));
    if (problem) throw new Error(problem);
    const replan = fresh['replan'] as Replan;
    const at = new Date().toISOString();
    if (approve) {
      await this.put(shipmentId, applyReplan(fresh, replan, String(me.id), at));
      await this.notifyCompany(fresh['deliveryProviderCompanyId'], 'Delivery change approved', `${fresh['shipmentNumber']}: the customer approved the new time.`, '/dashboard/service-provider/delivery-trips');
      return;
    }
    await this.put(shipmentId, { replan: { ...replan, status: 'rejected', respondedAt: at }, updatedAt: at });
    await this.notifyCompany(fresh['deliveryProviderCompanyId'], 'Delivery change rejected', `${fresh['shipmentNumber']}: the customer rejected the new time. Propose another plan or escalate.`, '/dashboard/service-provider/delivery-trips');
    await this.notifyAdmins('Delivery change rejected', `${fresh['shipmentNumber']}: the customer rejected the replan.`);
  }

  // ---- settlement (SP68 / ED06) ----------------------------------------------------------------------------------------

  async myStatement(): Promise<SettlementStatement> {
    const me = await this.providerId();
    const [own, contracts] = await Promise.all([this.rows({ deliveryProviderCompanyId: me }), this.rows({ recordType: 'contract', deliveryProviderCompanyId: me })]);
    return settlementStatement([...own, ...contracts], me);
  }

  async statementsForAdmin(): Promise<{ providerId: string; statement: SettlementStatement }[]> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can see delivery settlements.');
    const rows = await this.rows({});
    const providers = [...new Set(rows.filter((r) => r['recordType'] === 'shipment').map((r) => String(r['deliveryProviderCompanyId'] ?? '')).filter(Boolean))];
    return providers.map((providerId) => ({ providerId, statement: settlementStatement(rows, providerId) })).filter((p) => p.statement.lines.length);
  }

  /** Records a mock settlement of the "ready" legs. Re-reads first, so a leg already settled is never included again. */
  async recordSettlement(providerId: string): Promise<number> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can record a settlement.');
    const statement = settlementStatement(await this.rows({}), providerId);
    const record = buildSettlement(statement, providerId, String(this.auth.user()?.id ?? ''), new Date().toISOString());
    if (!record) throw new Error('No delivered leg is ready to settle.');
    await firstValueFrom(this.http.post(DELIVERIES_URL, record));
    await this.notifyCompany(providerId, 'Delivery settlement recorded', `Mock settlement of ${statement.readyTotal.toFixed(3)} JOD for ${(record['shipmentIds'] as string[]).length} delivered leg(s). No money was moved.`, '/dashboard/service-provider/delivery-trips');
    return statement.readyTotal;
  }
}
