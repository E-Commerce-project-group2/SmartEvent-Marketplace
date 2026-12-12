import { bookingDeliveryCharge } from './service-payment';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OrderService } from '../../features/customer/cart/order.service';
import type { OrderRecord } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import type { Address, CompanyRecord } from '../data/user-company.models';
import { BookingService } from '../services/booking.service';
import type { BookingRecord } from '../models/booking.model';
import { CategoryService } from '../services/category.service';
import { UserService } from '../data/user.service';
import { GOVERNORATES } from '../data/user-company.models';
import { cargoProblem } from './delivery-trips';
import { buildShipment, cityGovernorateIndex, contractFor, contractProblem, contractTransition, isEligibleDeliveryProvider, nextShipmentNumber, normalizeContract, quoteLeg, resolveGovernorate, shipmentProblem } from './delivery-cycle';
import type { ContractAction, DeliveryContract, LegQuote, ShipmentSource } from './delivery-cycle';
import { normalizeDeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import { SETTLEMENT_CONTRACT_VERSION, buildDrawnSignature, deliveryContractText, drawnSignatureMatches, drawnSignatureProblem } from './e-signature/drawn-signature';
import type { SignatureDrawing } from './e-signature/drawn-signature';
import { DELIVERIES_URL } from './delivery-api.config';

export { DELIVERIES_URL } from './delivery-api.config';

export interface ShippableRow {
  source: ShipmentSource;
  label: string;
  legType: 'delivery' | 'return';
  governorate: string;
  quote: LegQuote;
  problem: string;
  returnOnly?: boolean;
  booking?: Pick<BookingRecord, 'serviceSnapshot' | 'serviceType' | 'eventType' | 'schedule' | 'guests' | 'location'>;
}

function parseJordanLocalDateTime(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return Number.NaN;
  const instant = Date.parse(`${value}:00+03:00`);
  if (!Number.isFinite(instant)) return Number.NaN;
  return new Date(instant + 3 * 60 * 60 * 1000).toISOString().slice(0, 16) === value ? instant : Number.NaN;
}

/**
 * Supplier side of DEL-01/DEL-02: contracts with Delivery providers and shipment requests on /deliveries.
 * Checks run in the browser (MockAPI has no server rules): they guide honest users, they are not server-side security.
 * MockAPI has no transactions or unique keys: two tabs can still create the same leg at the same moment; the duplicate check reads first.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryCycleService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly notifications = inject(NotificationService);
  private readonly bookings = inject(BookingService);
  private readonly users = inject(UserService);

  /** The supplier: an equipment company, or (DFD SP21) a service provider that is not itself a Delivery provider. */
  private supplierId(): string {
    const u = this.auth.user();
    if (!u || !(u.role === 'company' || u.role === 'service_provider') || !u.companyId) throw new Error('Only an equipment company or a service provider can manage delivery.');
    return String(u.companyId);
  }

  private isServiceSupplier(): boolean {
    return this.auth.user()?.role === 'service_provider';
  }

  /** A Delivery provider cannot hire another Delivery provider. Checked against the API's category id, never assumed. */
  private async assertCanSupply(): Promise<void> {
    if (!this.isServiceSupplier()) return;
    const [me, deliveryId] = await Promise.all([this.companies.getById(this.supplierId()), this.deliveryCategoryId()]);
    if (!me) throw new Error('Your company profile could not be read.');
    if (deliveryId && String(me.serviceCategoryId) === String(deliveryId)) throw new Error('A delivery provider handles shipments itself and cannot contract another delivery provider.');
  }

  /** The Delivery category id as stored in the API (slug 'delivery'), never assumed. */
  async deliveryCategoryId(): Promise<string | null> {
    return (await this.categories.listProviderCategories()).find((c) => c.slug === 'delivery')?.id ?? null;
  }

  async providers(): Promise<CompanyRecord[]> {
    const id = await this.deliveryCategoryId();
    return (await this.companies.listAll()).filter((c) => isEligibleDeliveryProvider(c as never, id));
  }

  private async rows(params: Record<string, string>): Promise<Record<string, unknown>[]> {
    try {
      const rows = await firstValueFrom(this.http.get<unknown>(DELIVERIES_URL, { params }));
      if (!Array.isArray(rows)) throw new Error('The deliveries resource returned an unexpected answer.');
      return rows as Record<string, unknown>[];
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return []; // MockAPI: no match
      throw e;
    }
  }

  /** Decision 10: the customer's delivery charge for one of their own bookings (0 without a leg, null while a fee is pending). */
  async bookingChargeForCustomer(bookingId: string, customerId: string): Promise<number | null> {
    const rows = (await this.rows({ recordType: 'shipment', bookingId: String(bookingId) }))
      .filter((r) => String(r['bookingId']) === String(bookingId) && String(r['customerId']) === String(customerId));
    return bookingDeliveryCharge(rows);
  }

  async contracts(): Promise<DeliveryContract[]> {
    const supplier = this.supplierId();
    return (await this.rows({ recordType: 'contract', supplierCompanyId: supplier })).map(normalizeContract)
      .filter((c): c is DeliveryContract => !!c && c.supplierCompanyId === supplier);
  }

  /** The supplier's drawn signature is required: it is saved on the proposal together with a digest of the terms it signed. */
  async createContract(providerId: string, serviceAreas: string[], feePerLeg: number | null, feePayer: 'customer' | 'supplier' | null, drawing: SignatureDrawing, consent: boolean): Promise<DeliveryContract> {
    const supplier = this.supplierId();
    await this.assertCanSupply();
    const [provider, categoryId, existing] = await Promise.all([this.companies.getById(providerId), this.deliveryCategoryId(), this.contracts()]);
    const problem = contractProblem({ supplierCompanyId: supplier, provider: provider as never, deliveryCategoryId: categoryId, serviceAreas, feePerLeg, feePayer }, existing)
      || drawnSignatureProblem(drawing.image, drawing.points, consent);
    if (problem) throw new Error(problem);
    if (feePerLeg !== null && Math.abs(feePerLeg * 100 - Math.round(feePerLeg * 100)) > 0.000001) {
      throw new Error('Enter a delivery fee with at most two decimal places.');
    }
    const user = this.auth.user()!;
    const terms = { supplierCompanyId: supplier, deliveryProviderCompanyId: String(provider!.id), serviceAreas, feePerLeg, feePayer };
    const at = new Date().toISOString();
    // new contracts are signed on v3 (it says the delivery fee is settled outside the application)
    const supplierSignature = await buildDrawnSignature(deliveryContractText(terms, SETTLEMENT_CONTRACT_VERSION), drawing.image, user.name ?? '', String(user.id), at);
    const saved = normalizeContract(await firstValueFrom(this.http.post<unknown>(DELIVERIES_URL, {
      recordType: 'contract', ...terms, status: 'proposed', createdAt: at, supplierSignature,
    })));
    if (!saved) throw new Error('The contract was not saved correctly.');
    // only after the record exists
    await this.notifications.notifyUser(provider!.ownerUserId, 'delivery_due', 'Delivery contract proposal', 'A supplier proposed a delivery contract. Accept or decline it on your Deliveries page.', '/dashboard/service-provider/deliveries').catch(() => false);
    return saved;
  }

  /** Supplier: withdraw a proposal or end an active contract (reason required). Re-reads the record before writing. */
  async endContract(contract: DeliveryContract, reason = ''): Promise<void> {
    if (contract.supplierCompanyId !== this.supplierId()) throw new Error('This contract is not yours.');
    const fresh = await this.freshContract(contract.id);
    await this.applyTransition(fresh, 'supplier', fresh.status === 'proposed' ? 'withdraw' : 'end', reason, fresh.deliveryProviderCompanyId);
  }

  private async freshContract(id: string): Promise<DeliveryContract> {
    const fresh = normalizeContract(await firstValueFrom(this.http.get<unknown>(`${DELIVERIES_URL}/${encodeURIComponent(id)}`)));
    if (!fresh) throw new Error('The contract could not be read. Refresh and try again.');
    return fresh;
  }

  private async applyTransition(contract: DeliveryContract, actor: 'supplier' | 'provider', action: ContractAction, reason: string, notifyCompanyId: string, extra: Partial<DeliveryContract> = {}): Promise<void> {
    const patch = { ...contractTransition(contract, actor, action, reason), ...extra };
    if (action === 'end') {
      const shipments = await this.rows({ recordType: 'shipment', contractId: contract.id });
      const open = shipments.filter(shipment => {
        if (shipment['recordType'] !== 'shipment' || String(shipment['contractId']) !== contract.id) return false;
        const status = String(shipment['status']);
        const exception = shipment['exception'] as { resolved?: boolean } | null | undefined;
        if (status === 'delivered' || status === 'cancelled') return false;
        return status !== 'failed' || exception?.resolved !== true;
      });
      if (open.length) throw new Error('Finish or resolve the open shipments under this contract before ending it.');
    }
    await firstValueFrom(this.http.put(`${DELIVERIES_URL}/${contract.id}`, patch));
    const other = await this.companies.getById(notifyCompanyId).catch(() => null);
    if (other?.ownerUserId) {
      const title = { accept: 'Delivery contract accepted', decline: 'Delivery contract declined', withdraw: 'Delivery contract proposal withdrawn', end: 'Delivery contract ended' }[action];
      const supplierPage = other.companyType === 'service_provider' ? '/dashboard/service-provider/delivery' : '/dashboard/company/delivery';
      const link = actor === 'provider' ? supplierPage : '/dashboard/service-provider/delivery-contracts';
      await this.notifications.notifyUser(other.ownerUserId, 'delivery_due', title, reason.trim() || title, link).catch(() => false);
    }
  }

  // ---- Delivery provider side (category 8) ----

  private providerId(): string {
    const u = this.auth.user();
    if (!u || u.role !== 'service_provider' || !u.companyId) throw new Error('Only a delivery provider can answer contract proposals.');
    return String(u.companyId);
  }

  async providerContracts(): Promise<DeliveryContract[]> {
    const me = this.providerId();
    return (await this.rows({ recordType: 'contract', deliveryProviderCompanyId: me })).map(normalizeContract)
      .filter((c): c is DeliveryContract => !!c && c.deliveryProviderCompanyId === me)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Service-level defense in depth, on top of the route guards (core/auth/auth.guards.ts): the acting company must
   * still be approved and in the Delivery category right now, not merely role + companyId as providerId() checks -
   * never assumed, the same fail-closed rule categoryGuard uses. Catches a company whose category or approval
   * changed after a contract was proposed to it.
   */
  private async assertIsDeliveryProvider(companyId: string): Promise<void> {
    const [company, deliveryId] = await Promise.all([this.companies.getById(companyId), this.deliveryCategoryId()]);
    if (!isEligibleDeliveryProvider(company as never, deliveryId)) throw new Error('Your company is not an approved Delivery provider.');
  }

  /** Provider: accept (drawn signature required) or decline a proposal, or end an active contract (reason required). */
  async providerAct(contract: DeliveryContract, action: 'accept' | 'decline' | 'end', reason = '', drawing: SignatureDrawing | null = null, consent = false): Promise<void> {
    const me = this.providerId();
    if (contract.deliveryProviderCompanyId !== me) throw new Error('This contract is not addressed to your company.');
    await this.assertIsDeliveryProvider(me);
    const fresh = await this.freshContract(contract.id);
    if (action !== 'accept') return this.applyTransition(fresh, 'provider', action, reason, fresh.supplierCompanyId);
    const problem = drawnSignatureProblem(drawing?.image ?? '', drawing?.points ?? 0, consent);
    if (problem) throw new Error(problem);
    // the provider signs the terms as they are now; a proposal whose terms changed after the supplier signed is refused
    const text = deliveryContractText(fresh);
    if (fresh.supplierSignature && !(await drawnSignatureMatches(fresh.supplierSignature, text))) throw new Error('The contract terms changed after the supplier signed. Ask the supplier to propose it again.');
    const user = this.auth.user()!;
    const providerSignature = await buildDrawnSignature(text, drawing!.image, user.name ?? '', String(user.id), new Date().toISOString());
    await this.applyTransition(fresh, 'provider', 'accept', reason, fresh.supplierCompanyId, { providerSignature });
  }

  // ---- Admin oversight (read-only) ----

  /** Every contract and shipment, for the admin delivery oversight page. */
  async allForAdmin(): Promise<{ contracts: DeliveryContract[]; shipments: Record<string, unknown>[] }> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can see all delivery records.');
    const rows = await this.rows({});
    return {
      contracts: rows.map(normalizeContract).filter((c): c is DeliveryContract => !!c).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      shipments: rows.filter((r) => r['recordType'] === 'shipment'),
    };
  }

  /** Admin: mark a reported shipment exception as resolved, with a note. Keeps the original report. */
  async resolveException(shipmentId: string, note: string): Promise<void> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can resolve delivery exceptions.');
    const text = note.trim();
    if (!text) throw new Error('Write how the exception was resolved.');
    if (text.length > 500) throw new Error('The note can be at most 500 characters.');
    const row = await firstValueFrom(this.http.get<Record<string, unknown>>(`${DELIVERIES_URL}/${encodeURIComponent(shipmentId)}`));
    const exception = row?.['exception'] as Record<string, unknown> | null | undefined;
    if (!exception || exception['resolved'] === true) throw new Error('This shipment has no open exception.');
    await firstValueFrom(this.http.put(`${DELIVERIES_URL}/${encodeURIComponent(shipmentId)}`, {
      exception: { ...exception, resolved: true, resolution: text, resolvedAt: new Date().toISOString(), resolvedBy: this.auth.user()?.id ?? '' },
    }));
  }

  private source(type: 'order' | 'rental', r: OrderRecord | RentalRecord, address: Address | undefined): ShipmentSource {
    return {
      type, id: String(r.id), supplierCompanyId: String(r.companyId), customerId: String(r.customerId), status: r.status,
      dropoff: { name: address?.recipientName ?? '', phone: address?.phone ?? '', address: [address?.line1, address?.line2].filter(Boolean).join(', '), city: address?.city ?? '' },
    };
  }

  /** Orders and rentals of this supplier (or, for a service provider, its confirmed bookings) with the legs that can be requested now. */
  async shippable(): Promise<ShippableRow[]> {
    const supplier = this.supplierId();
    if (this.isServiceSupplier()) return this.shippableBookings(supplier);
    const [orders, rentals, contracts, shipments] = await Promise.all([
      this.orders.getByCompany(supplier), this.rentals.getByCompany(supplier), this.contracts(), this.rows({ recordType: 'shipment', supplierCompanyId: supplier }),
    ]);
    const rows: ShippableRow[] = [];
    const add = (source: ShipmentSource, label: string, legType: 'delivery' | 'return', address: Address | undefined) => {
      const governorate = address?.governorate ?? '';
      const contract = contractFor(contracts, supplier, governorate);
      rows.push({ source, label, legType, governorate, quote: quoteLeg(contract), problem: shipmentProblem(source, legType, contract, shipments) });
    };
    for (const o of orders.filter((o) => o.delivery?.method === 'delivery' && ['confirmed', 'shipped'].includes(o.status))) add(this.source('order', o, o.delivery.address as Address), o.orderNumber || o.id, 'delivery', o.delivery.address as Address);
    for (const r of rentals.filter(r => r.delivery?.method === 'delivery' &&
      ((r.status === 'approved' && r.payment?.status === 'paid') || ['delivered', 'overdue'].includes(r.status)))) {
      add(this.source('rental', r, r.delivery?.address as Address), r.rentalNumber || r.id, r.status === 'approved' ? 'delivery' : 'return', r.delivery?.address as Address);
    }
    return rows;
  }

  /** DFD SP21: confirmed service bookings of this provider. Only logistics fields go to the carrier: name, phone, address, city. */
  private async shippableBookings(supplier: string): Promise<ShippableRow[]> {
    await this.assertCanSupply();
    const [bookings, contracts, shipments, companies] = await Promise.all([
      this.bookings.listByCompany(supplier), this.contracts(), this.rows({ recordType: 'shipment', supplierCompanyId: supplier }), this.companies.listAll(),
    ]);
    // Existing location data already in the project (every company address is governorate-validated at registration),
    // used only to resolve a free-text booking city - never the requesting supplier's own governorate as a guess.
    const knownCities = cityGovernorateIndex(companies.map((c) => c.address));
    const rows: ShippableRow[] = [];
    for (const b of bookings.filter((x) => ['confirmed', 'completed'].includes(x.status) && x.serviceType !== 'venue')) {
      const customer = await this.users.getById(String(b.customerId)).catch(() => null);
      const source: ShipmentSource = {
        type: 'booking', id: String(b.id), supplierCompanyId: String(b.companyId), customerId: String(b.customerId), status: b.status,
        dropoff: { name: customer?.name ?? '', phone: customer?.phone ?? '', address: b.location?.address ?? '', city: b.location?.city ?? '' },
      };
      const governorate = resolveGovernorate(b.location?.city, GOVERNORATES, knownCities);
      const contract = governorate ? contractFor(contracts, supplier, governorate) : null;
      const activeBookingLegs = shipments.filter((s) => String(s['bookingId'] ?? '') === String(b.id) && s['sourceType'] === 'booking'
        && !['failed', 'cancelled'].includes(String(s['status'])));
      const hasDelivery = activeBookingLegs.some((s) => s['legType'] === 'delivery');
      const hasReturn = activeBookingLegs.some((s) => s['legType'] === 'return');
      if (b.status === 'completed' && !hasDelivery) continue;
      const returnOnly = hasDelivery && !hasReturn;
      const problem = governorate
        ? returnOnly ? '' : shipmentProblem(source, 'delivery', contract, shipments)
        : 'The delivery location\'s governorate could not be determined. Ask the customer to confirm a known city or governorate.';
      const legType = returnOnly ? 'return' : 'delivery';
      rows.push({ source, label: b.bookingNumber || b.id, legType, governorate, quote: quoteLeg(contract, { sourceType: 'booking', legType }), problem, returnOnly,
        booking: { serviceSnapshot: b.serviceSnapshot, serviceType: b.serviceType, eventType: b.eventType, schedule: b.schedule, guests: b.guests, location: b.location } });
    }
    return rows;
  }

  async requestShipment(row: ShippableRow, weightKg: number | null = null, volumeM3: number | null = null, contractId?: string, returnPickupLocal?: string, returnContractId?: string): Promise<string> {
    const supplier = this.supplierId();
    const cargoError = cargoProblem(weightKg, volumeM3);
    if (cargoError) throw new Error(cargoError);
    await this.assertCanSupply();
    const [contracts, shipments, me, allCompanies] = await Promise.all([
      this.contracts(), this.rows({ recordType: 'shipment', supplierCompanyId: supplier }), this.companies.getById(supplier), this.companies.listAll(),
    ]);
    // re-read the transaction: its status may have changed since the list was shown
    const fresh = row.source.type === 'order'
      ? (await this.orders.getByCompany(supplier)).find((o) => String(o.id) === row.source.id)
      : row.source.type === 'rental'
        ? (await this.rentals.getByCompany(supplier)).find((r) => String(r.id) === row.source.id)
        : await this.bookings.getById(row.source.id).then((b) => (b && String(b.companyId) === supplier ? b : undefined));
    if (!fresh || !me) throw new Error('The order, rental or booking is no longer available.');
    const isBooking = row.source.type === 'booking';
    const address = !isBooking && 'delivery' in fresh ? fresh.delivery?.address as Address | undefined : undefined;
    const booking = isBooking ? fresh as BookingRecord : null;
    const governorate = booking
      ? resolveGovernorate(booking.location?.city, GOVERNORATES, cityGovernorateIndex(allCompanies.map((c) => c.address)))
      : address?.governorate ?? '';
    if (governorate !== row.governorate) throw new Error('The delivery address changed. Refresh and choose a carrier again.');
    const freshAddress = booking ? { address: booking.location?.address ?? '', city: booking.location?.city ?? '' }
      : address ? { address: [address.line1, address.line2].filter(Boolean).join(', '), city: address.city } : null;
    if (freshAddress && (freshAddress.city !== row.source.dropoff.city || freshAddress.address !== row.source.dropoff.address)) {
      throw new Error('The delivery address changed. Refresh and choose a carrier again.');
    }
    const source = { ...row.source, status: fresh.status };
    const contract = contractFor(contractId ? contracts.filter(c => c.id === contractId) : contracts, supplier, governorate);
    if (contractId && !contract) throw new Error('The selected contract is no longer active or does not cover this address.');
    if (row.source.type === 'booking') {
      const currentBooking = fresh as BookingRecord;
      if (!['confirmed', 'completed'].includes(currentBooking.status) || String(currentBooking.companyId) !== supplier) throw new Error('This service booking is no longer active for delivery.');
      const deliveryContract = row.returnOnly ? null : contract;
      const selectedReturnContractId = returnContractId ?? (row.returnOnly ? contractId : undefined);
      const returnContract = selectedReturnContractId
        ? contractFor(contracts.filter(c => c.id === selectedReturnContractId), supplier, governorate)
        : null;
      if (!row.returnOnly && !deliveryContract) throw new Error('Choose an active delivery company for delivery to the event.');
      if (returnPickupLocal && !returnContract) throw new Error('Choose an active delivery company for return collection.');
      const eventEnd = Date.parse(`${currentBooking.schedule.date}T${currentBooking.schedule.endTime}:00+03:00`);
      let returnPickupAt: string | null = null;
      if (returnPickupLocal) {
        const parsed = parseJordanLocalDateTime(returnPickupLocal);
        if (!Number.isFinite(eventEnd) || !Number.isFinite(parsed) || parsed <= eventEnd || parsed <= Date.now()) {
          throw new Error('Choose a future return pickup time after the event ends.');
        }
        returnPickupAt = new Date(parsed).toISOString();
      }
      const pickup = { name: me.name, phone: me.contact?.phone ?? '', address: me.address?.line1 ?? '', city: me.address?.city ?? '' };
      const deliveryQuote = quoteLeg(deliveryContract, { sourceType: 'booking', legType: 'delivery' });
      const returnQuote = quoteLeg(returnContract, { sourceType: 'booking', legType: 'return' });
      const activeLegs = shipments.filter((s) => String(s['bookingId'] ?? '') === row.source.id && s['sourceType'] === 'booking'
        && !['failed', 'cancelled'].includes(String(s['status'])));
      const existingDelivery = activeLegs.find((s) => s['legType'] === 'delivery');
      const existingReturn = activeLegs.find((s) => s['legType'] === 'return');
      if (currentBooking.status === 'completed' && !existingDelivery) throw new Error('A completed booking can only request return collection for an existing delivery.');
      if (existingReturn && returnPickupAt && String(existingReturn['scheduledPickupAt'] ?? '') !== returnPickupAt) {
        throw new Error('A return pickup is already scheduled for this booking. Refresh the shipment list to review it.');
      }
      const createdLegs: string[] = [];
      // a re-request after a failed or cancelled leg gets its own number (SH-B7-D2)
      let deliveryNumber = `SH-B${row.source.id}-D`;
      let returnNumber = `SH-B${row.source.id}-R`;
      if (!existingDelivery) {
        const problem = shipmentProblem(source, 'delivery', deliveryContract, shipments);
        if (problem) throw new Error(problem);
        deliveryNumber = nextShipmentNumber(deliveryNumber, shipments);
        const number = deliveryNumber;
        const saved = await firstValueFrom(this.http.post<Record<string, unknown>>(DELIVERIES_URL, buildShipment(source, 'delivery', deliveryContract!, pickup, deliveryQuote, new Date().toISOString(), number, weightKg !== null && volumeM3 !== null ? { weightKg, volumeM3 } : null)));
        if (!saved?.['id']) throw new Error('The service delivery shipment was not saved. Refresh and retry safely.');
        createdLegs.push('delivery');
      }
      if (returnPickupAt && !existingReturn) {
        const problem = shipmentProblem(source, 'return', returnContract, shipments);
        if (problem) throw new Error(problem);
        returnNumber = nextShipmentNumber(returnNumber, shipments);
        const number = returnNumber;
        const saved = await firstValueFrom(this.http.post<Record<string, unknown>>(DELIVERIES_URL, buildShipment(source, 'return', returnContract!, pickup, returnQuote, new Date().toISOString(), number, weightKg !== null && volumeM3 !== null ? { weightKg, volumeM3 } : null, returnPickupAt)));
        if (!saved?.['id']) throw new Error('Delivery was requested, but the return shipment was not saved. Refresh and retry to finish the return request.');
        createdLegs.push('return');
      }
      if (createdLegs.includes('delivery') || createdLegs.includes('return')) {
        const requested = createdLegs.length > 1 ? 'delivery and return shipments' : `${createdLegs[0]} shipment`;
        const providerLegs = new Map<string, string[]>();
        if (createdLegs.includes('delivery') && deliveryContract) providerLegs.set(deliveryContract.deliveryProviderCompanyId, ['delivery']);
        if (createdLegs.includes('return') && returnContract) providerLegs.set(returnContract.deliveryProviderCompanyId, [...(providerLegs.get(returnContract.deliveryProviderCompanyId) ?? []), 'return']);
        for (const [providerCompanyId, legs] of providerLegs) {
          const provider = await this.companies.getById(providerCompanyId);
          const requested = legs.length > 1 ? 'delivery and return shipments' : `${legs[0]} shipment`;
          if (provider) await this.notifications.notifyUser(provider.ownerUserId, 'delivery_due', 'New service shipment', `${row.label}: ${requested} waiting for a driver.`, '/dashboard/service-provider/deliveries').catch(() => false);
        }
        const returnOnlyRequest = createdLegs.length === 1 && createdLegs[0] === 'return';
        await this.notifications.notifyUser(source.customerId, 'delivery_due', returnOnlyRequest ? 'Service return collection requested' : 'Service delivery requested', `${row.label}: the supplier requested ${requested}.`, '/services/my-bookings').catch(() => false);
      }
      return createdLegs.includes('delivery') ? deliveryNumber : returnNumber;
    }
    if (row.source.type === 'rental' && row.legType === 'delivery' &&
        (!('payment' in fresh) || fresh.payment?.status !== 'paid')) {
      throw new Error('The customer must pay for the rental before requesting delivery.');
    }
    const problem = shipmentProblem(source, row.legType, contract, shipments);
    if (problem) throw new Error(problem);
    const pickup = { name: me.name, phone: me.contact?.phone ?? '', address: me.address?.line1 ?? '', city: me.address?.city ?? '' };
    // a re-request after a failed or cancelled leg gets its own number (SH-O12-D2)
    const number = nextShipmentNumber(`SH-${{ order: 'O', rental: 'R', booking: 'B' }[row.source.type]}${row.source.id}-${row.legType === 'delivery' ? 'D' : 'R'}`, shipments);
    const saved = await firstValueFrom(this.http.post<Record<string, unknown>>(DELIVERIES_URL, buildShipment(source, row.legType, contract!, pickup, quoteLeg(contract), new Date().toISOString(), number, weightKg !== null && volumeM3 !== null ? { weightKg, volumeM3 } : null)));
    if (!saved?.['id']) throw new Error('The shipment was not saved.');
    const provider = await this.companies.getById(contract!.deliveryProviderCompanyId);
    if (provider) await this.notifications.notifyUser(provider.ownerUserId, 'delivery_due', 'New shipment', `${number}: a ${row.legType} leg is waiting for a driver.`, '/dashboard/service-provider/deliveries').catch(() => false);
    await this.notifications.notifyUser(source.customerId, 'delivery_due', 'Delivery requested', `${row.label}: the supplier requested the ${row.legType === 'delivery' ? 'delivery' : 'return pickup'}.`, row.source.type === 'order' ? `/cart/orders/${row.source.id}` : row.source.type === 'rental' ? `/rentals/order/${row.source.id}` : '/services/my-bookings').catch(() => false);
    return String(saved['id']);
  }

  /** This supplier's own requested shipments (any status), for the tracking timeline on Hire Delivery - the same
   * rows shippable() already reads to work out what still needs requesting, just returned in full instead of only
   * used to filter eligibility. */
  async myShipments(): Promise<DeliveryShipment[]> {
    const supplier = this.supplierId();
    const rows = await this.rows({ recordType: 'shipment', supplierCompanyId: supplier });
    return rows.map(normalizeDeliveryShipment).filter((s): s is DeliveryShipment => !!s);
  }
}
