export type DeliveryIdentifier = string | number;
export type DeliveryStatus = 'pending' | 'assigned' | 'picked_up' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';

export interface DeliveryLocation { city?: string; lat?: number; lng?: number; }
export interface DeliveryParty { name: string; phone: string; address: string; city: string; lat?: number; lng?: number; }
export interface DeliveryVehicle { type: string; plateNumber: string; model: string; color: string; make?: string; }
export interface DeliveryDriver { id?: DeliveryIdentifier; name: string; phone: string; rating?: number; }
export interface DeliveryProof {
  photoUrl?: string | null;
  signatureUrl?: string | null;
  notes: string;
  capturedAt: string;
  handoff?: { location: DeliveryLocation | null; confirmedAt?: string; confirmedByUserId?: string };
}
export interface DeliveryTrackingEntry { status: string; at: string; note: string; location: DeliveryLocation | null; }
export interface DeliveryShipment {
  id: string;
  shipmentNumber: string;
  sourceType?: 'order' | 'rental' | 'booking';
  orderId?: DeliveryIdentifier | null;
  rentalId?: DeliveryIdentifier | null;
  /** DFD SP21: a service provider's delivery leg for a confirmed service booking (sourceType 'booking'). */
  bookingId?: DeliveryIdentifier | null;
  legType: 'delivery' | 'return';
  supplierCompanyId: DeliveryIdentifier;
  deliveryProviderCompanyId: DeliveryIdentifier;
  deliveryServiceId?: DeliveryIdentifier | null;
  contractId?: DeliveryIdentifier | null;
  customerId?: DeliveryIdentifier | null;
  status: DeliveryStatus;
  pickup: DeliveryParty;
  dropoff: DeliveryParty;
  vehicle: DeliveryVehicle | null;
  driver: DeliveryDriver | null;
  scheduledPickupAt?: string | null;
  pickedUpAt?: string | null;
  estimatedDeliveryAt?: string | null;
  deliveredAt?: string | null;
  deliveryFee?: number;
  quoteStatus?: 'quoted' | 'pending';
  feePayer?: string;
  currency?: string;
  trackingHistory: DeliveryTrackingEntry[];
  pickupProof: DeliveryProof | null;
  deliveryProof: DeliveryProof | null;
  exception: { code: string; reason: string; reportedAt: string; resolved: boolean } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliveryProgressInput {
  status: DeliveryStatus;
  note?: string;
  location?: string;
  vehicle?: DeliveryVehicle;
  driver?: DeliveryDriver;
  scheduledPickupAt?: string;
}

/** DFD SP21/DEL-02: a booking delivery must leave the supplier before the event; a return must wait until after it ends. */
export function serviceBookingPickupProblem(
  shipment: DeliveryShipment,
  schedule: { date: string; startTime: string; endTime: string },
  proposedPickupLocal: string,
  nextStatus: DeliveryStatus,
  now = Date.now(),
): string {
  const start = Date.parse(`${schedule.date}T${schedule.startTime}:00+03:00`);
  const end = Date.parse(`${schedule.date}T${schedule.endTime}:00+03:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'The booking has an invalid event schedule.';
  const planned = shipment.legType === 'return'
    ? Date.parse(shipment.scheduledPickupAt ?? '')
    : nextStatus === 'assigned' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(proposedPickupLocal)
      ? Date.parse(`${proposedPickupLocal}:00+03:00`)
      : Date.parse(shipment.scheduledPickupAt ?? '');
  if (shipment.legType === 'delivery' && nextStatus === 'assigned'
      && Number.isFinite(planned)
      && new Date(planned + 3 * 60 * 60 * 1000).toISOString().slice(0, 16) !== proposedPickupLocal) {
    return 'Enter a valid Jordan date and time for supplier pickup.';
  }
  if (!Number.isFinite(planned)) return shipment.legType === 'return'
    ? 'The return pickup time is missing. Ask the service provider to schedule it after the event.'
    : 'Choose a supplier pickup time before assigning the driver.';
  if (shipment.legType === 'return') {
    if (planned <= end) return 'The return pickup must be scheduled after the event ends.';
    if (nextStatus === 'picked_up' && now < planned) return 'It is too early to collect the service equipment. Return pickup is scheduled after the event.';
    return '';
  }
  if (planned >= start) return 'Arrange supplier pickup early enough for delivery before the event starts.';
  if (nextStatus === 'assigned' && planned <= now) return 'Choose a future supplier pickup time before assigning the driver.';
  return '';
}

/**
 * Product shipments only (a sale or a rental, never a service booking; approved by Dana): the driver cannot confirm
 * pickup before the planned pickup time, for the delivery leg and for the return leg.
 * earlyReturnLocal: the customer's early return time (Jordan time, "YYYY-MM-DDTHH:mm"); a return may start from it.
 * A shipment saved without a pickup time is not blocked, because there is no time to compare with.
 */
export function productPickupProblem(shipment: DeliveryShipment, nextStatus: DeliveryStatus, now: number, earlyReturnLocal = ''): string {
  if (shipment.sourceType === 'booking' || shipment.bookingId) return '';
  if (nextStatus !== 'picked_up') return '';

  let planned = Date.parse(shipment.scheduledPickupAt ?? '');
  if (!Number.isFinite(planned)) return '';

  if (shipment.legType === 'return' && earlyReturnLocal) {
    const early = Date.parse(`${earlyReturnLocal}:00+03:00`);
    if (Number.isFinite(early) && early < planned) planned = early;
  }

  if (now >= planned) return '';
  return shipment.legType === 'return'
    ? 'It is too early to collect the rental from the customer. Wait until the scheduled return pickup time.'
    : 'It is too early to confirm pickup. Wait until the scheduled pickup time.';
}

const statuses: readonly string[] = ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'cancelled'];
const transitions: Record<string, readonly DeliveryStatus[]> = {
  pending: ['assigned', 'failed'],
  assigned: ['picked_up', 'failed'],
  picked_up: ['in_transit', 'failed'],
  in_transit: ['delivered', 'failed'],
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function party(value: unknown): DeliveryParty | null {
  const item = record(value);
  if (!item) return null;
  const result = {
    name: text(item['name'] ?? item['contactName']), phone: text(item['phone']),
    address: text(item['address']), city: text(item['city']),
    ...(typeof item['lat'] === 'number' ? { lat: item['lat'] } : {}),
    ...(typeof item['lng'] === 'number' ? { lng: item['lng'] } : {}),
  };
  return result.name && result.address && result.city ? result : null;
}

function vehicle(value: unknown): DeliveryVehicle | null {
  const item = record(value);
  if (!item) return null;
  const result = { type: text(item['type']), plateNumber: text(item['plateNumber']), model: text(item['model']), color: text(item['color']), ...(text(item['make']) ? { make: text(item['make']) } : {}) };
  return Object.values(result).every(Boolean) ? result : null;
}

function driver(value: unknown): DeliveryDriver | null {
  const item = record(value);
  if (!item) return null;
  const name = text(item['name']);
  const phone = text(item['phone']);
  if (!name || !phone) return null;
  return { name, phone, ...(item['id'] !== undefined ? { id: item['id'] as DeliveryIdentifier } : {}), ...(typeof item['rating'] === 'number' ? { rating: item['rating'] } : {}) };
}

function proof(value: unknown): DeliveryProof | null {
  const item = record(value);
  if (!item) return null;
  const capturedAt = text(item['capturedAt']);
  if (!capturedAt) return null;
  const handoff = record(item['handoff']);
  const city = text(record(handoff?.['location'])?.['city']);
  const confirmedAt = text(handoff?.['confirmedAt']);
  const confirmedByUserId = text(handoff?.['confirmedByUserId']);
  return {
    notes: text(item['notes']), capturedAt, photoUrl: text(item['photoUrl']) || null, signatureUrl: text(item['signatureUrl']) || null,
    ...(handoff ? { handoff: { location: city ? { city } : null, ...(confirmedAt && confirmedByUserId ? { confirmedAt, confirmedByUserId } : {}) } } : {}),
  };
}

function tracking(value: unknown): DeliveryTrackingEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const item = record(raw);
    if (!item || !text(item['status']) || !text(item['at'])) return [];
    const place = record(item['location']);
    const location = place ? {
      ...(text(place['city']) ? { city: text(place['city']) } : {}),
      ...(typeof place['lat'] === 'number' ? { lat: place['lat'] } : {}),
      ...(typeof place['lng'] === 'number' ? { lng: place['lng'] } : {}),
    } : null;
    return [{ status: text(item['status']), at: text(item['at']), note: text(item['note']), location }];
  });
}

/** Reject unrelated MockAPI placeholder rows before they reach the delivery UI. */
export function normalizeDeliveryShipment(value: unknown): DeliveryShipment | null {
  const item = record(value);
  if (!item) return null;
  const id = text(item['id']);
  const shipmentNumber = text(item['shipmentNumber']);
  const status = text(item['status']);
  const legType = text(item['legType']);
  const providerId = item['deliveryProviderCompanyId'];
  const supplierId = item['supplierCompanyId'];
  const pickup = party(item['pickup']);
  const dropoff = party(item['dropoff']);
  // Integration rule (DEL-01/02): only records marked recordType "shipment" are shipments (contracts and old rows without the marker are not).
  // A shipment belongs to one transaction: an order, a rental or (SP21) a service booking. A row holding more than one id is accepted
  // only when sourceType says which one it is.
  const has = (key: string) => item[key] !== undefined && item[key] !== null && item[key] !== '';
  const hasOrder = has('orderId');
  const hasRental = has('rentalId');
  const hasBooking = has('bookingId');
  const explicitSource = item['sourceType'] === 'order' || item['sourceType'] === 'rental' || item['sourceType'] === 'booking';
  const idCount = Number(hasOrder) + Number(hasRental) + Number(hasBooking);
  if (item['recordType'] !== 'shipment' || idCount === 0 || (idCount > 1 && !explicitSource)) return null;
  if (item['sourceType'] === 'booking' && !hasBooking) return null;
  if (!id || !shipmentNumber || !statuses.includes(status) || !['delivery', 'return'].includes(legType)
      || providerId === undefined || providerId === null || supplierId === undefined || supplierId === null || !pickup || !dropoff) return null;
  const exceptionValue = record(item['exception']);
  const exception = exceptionValue && text(exceptionValue['reason']) ? {
    code: text(exceptionValue['code']) || 'DELIVERY_EXCEPTION', reason: text(exceptionValue['reason']),
    reportedAt: text(exceptionValue['reportedAt']), resolved: exceptionValue['resolved'] === true,
  } : null;
  return {
    id, shipmentNumber,
    ...(explicitSource ? { sourceType: item['sourceType'] as 'order' | 'rental' | 'booking' } : {}),
    orderId: (item['orderId'] as DeliveryIdentifier | null | undefined) ?? null,
    rentalId: (item['rentalId'] as DeliveryIdentifier | null | undefined) ?? null,
    ...(hasBooking ? { bookingId: item['bookingId'] as DeliveryIdentifier } : {}),
    legType: legType as DeliveryShipment['legType'], supplierCompanyId: supplierId as DeliveryIdentifier,
    deliveryProviderCompanyId: providerId as DeliveryIdentifier,
    deliveryServiceId: (item['deliveryServiceId'] as DeliveryIdentifier | null | undefined) ?? null,
    contractId: (item['contractId'] as DeliveryIdentifier | null | undefined) ?? null,
    customerId: (item['customerId'] as DeliveryIdentifier | null | undefined) ?? null,
    status: status as DeliveryStatus, pickup, dropoff, vehicle: vehicle(item['vehicle']), driver: driver(item['driver']),
    scheduledPickupAt: text(item['scheduledPickupAt']) || null, pickedUpAt: text(item['pickedUpAt']) || null,
    estimatedDeliveryAt: text(item['estimatedDeliveryAt']) || null, deliveredAt: text(item['deliveredAt']) || null,
    deliveryFee: typeof item['deliveryFee'] === 'number' ? item['deliveryFee'] : 0,
    ...(item['quoteStatus'] === 'quoted' || item['quoteStatus'] === 'pending' ? { quoteStatus: item['quoteStatus'] } : {}),
    feePayer: text(item['feePayer']), currency: text(item['currency']), trackingHistory: tracking(item['trackingHistory']),
    pickupProof: proof(item['pickupProof']), deliveryProof: proof(item['deliveryProof']), exception,
    createdAt: text(item['createdAt']), updatedAt: text(item['updatedAt']),
  };
}

export function listProviderDeliveries(values: readonly unknown[], companyId: string): DeliveryShipment[] {
  if (!companyId.trim()) return [];
  return values.map(normalizeDeliveryShipment).filter((item): item is DeliveryShipment =>
    !!item && String(item.deliveryProviderCompanyId) === companyId.trim());
}

export function listShipmentsForOrder(values: readonly unknown[], orderId: string): DeliveryShipment[] {
  if (!orderId.trim()) return [];
  return values.map(normalizeDeliveryShipment).filter((item): item is DeliveryShipment =>
    !!item && String(item.orderId ?? '') === orderId.trim()
      && (item.sourceType === 'order' || (!item.sourceType && item.rentalId == null)));
}

export function listShipmentsForRental(values: readonly unknown[], rentalId: string): DeliveryShipment[] {
  if (!rentalId.trim()) return [];
  return values.map(normalizeDeliveryShipment).filter((item): item is DeliveryShipment =>
    !!item && String(item.rentalId ?? '') === rentalId.trim()
      && (item.sourceType === 'rental' || (!item.sourceType && item.orderId == null)));
}

export function salePickupWindow(shipment: DeliveryShipment): { from: number; until: number } | null {
  if (!(shipment.sourceType === 'order' || (!shipment.sourceType && shipment.orderId && !shipment.rentalId))) return null;
  const from = Date.parse(shipment.createdAt ?? shipment.trackingHistory[0]?.at ?? '');
  return Number.isFinite(from) ? { from, until: from + 3 * 24 * 60 * 60 * 1000 } : null;
}

export function deliveryAssignmentProblem(vehicleInput: unknown, driverInput: unknown): string {
  const assignedVehicle = vehicle(vehicleInput);
  const assignedDriver = driver(driverInput);
  if (!assignedVehicle || !assignedDriver) return 'Fill in all vehicle and driver fields.';
  const plate = assignedVehicle.plateNumber.replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x660));
  if (!/^\d{1,3}[ -]?\d{1,6}$/.test(plate)) return 'Enter a valid plate number, such as 12-34567.';
  const phone = assignedDriver.phone.replace(/[\s-]/g, '')
    .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x660));
  if (!/^\+?\d{7,15}$/.test(phone)) return 'Enter a valid driver phone number, such as 0791234567.';
  return '';
}

export function prepareDeliveryProgressUpdate(current: DeliveryShipment, input: DeliveryProgressInput, at: string): Partial<DeliveryShipment> | null {
  if (!transitions[current.status]?.includes(input.status) || input.status === current.status) return null;
  const note = text(input.note);
  if (!note) return null;
  if (input.status === 'assigned') {
    if (current.sourceType === 'booking') {
      if (!vehicle(input.vehicle) || !driver(input.driver)) return null;
      if (current.legType === 'delivery' && input.scheduledPickupAt === undefined) return null;
      if (current.legType === 'return' && !current.scheduledPickupAt) return null;
    } else if (deliveryAssignmentProblem(input.vehicle, input.driver)) return null;
  }

  const location = text(input.location) ? { city: text(input.location) } : null;
  const patch: Partial<DeliveryShipment> = {
    status: input.status,
    updatedAt: at,
    trackingHistory: [...current.trackingHistory, { status: input.status, at, note, location }],
  };
  if (input.status === 'assigned') {
    patch.vehicle = vehicle(input.vehicle);
    patch.driver = driver(input.driver);
    if (input.scheduledPickupAt !== undefined) {
      const pickup = Date.parse(input.scheduledPickupAt);
      if (!Number.isFinite(pickup) || pickup <= Date.parse(at)) return null;
      const window = salePickupWindow(current);
      if (window && (pickup < window.from || pickup > window.until)) return null;
      patch.scheduledPickupAt = new Date(pickup).toISOString();
    }
  }
  if (input.status === 'picked_up') {
    patch.pickedUpAt = at;
    patch.pickupProof = { notes: note, capturedAt: at, photoUrl: null, signatureUrl: null };
  }
  if (input.status === 'delivered') {
    patch.deliveredAt = at;
    patch.deliveryProof = { notes: note, capturedAt: at, photoUrl: null, signatureUrl: null };
  }
  if (input.status === 'failed') patch.exception = { code: 'DELIVERY_EXCEPTION', reason: note, reportedAt: at, resolved: false };
  return patch;
}

export type HandoffStep = 'picked_up' | 'delivered';
export type HandoffRole = 'company' | 'customer';
export type HandoffShipment = Pick<DeliveryShipment, 'id' | 'sourceType' | 'orderId' | 'rentalId' | 'bookingId' | 'legType' | 'supplierCompanyId' | 'customerId'>
  & Partial<Pick<DeliveryShipment, 'pickupProof' | 'deliveryProof'>> & { status: string };
export type HandoffActor = { id: string; role: string; companyId?: string | null };

export function handoffRole(shipment: HandoffShipment, step: HandoffStep): HandoffRole | null {
  if (shipment.sourceType === 'booking' || shipment.bookingId ||
      (shipment.orderId && (shipment.rentalId || shipment.legType !== 'delivery' || shipment.sourceType === 'rental')) ||
      (!shipment.orderId && (!shipment.rentalId || shipment.sourceType === 'order'))) return null;
  return (shipment.legType === 'return') === (step === 'picked_up') ? 'customer' : 'company';
}

function handoffProof(shipment: HandoffShipment, step: HandoffStep): DeliveryProof | null | undefined {
  return step === 'picked_up' ? shipment.pickupProof : shipment.deliveryProof;
}

export function pendingEquipmentHandoff(shipment: HandoffShipment): HandoffStep | null {
  const step = shipment.status === 'assigned' ? 'picked_up' : shipment.status === 'in_transit' ? 'delivered' : null;
  if (!step || !handoffRole(shipment, step)) return null;
  const handoff = handoffProof(shipment, step)?.handoff;
  return handoff && !handoff.confirmedAt ? step : null;
}

function isHandoffActor(shipment: HandoffShipment, step: HandoffStep, actor: HandoffActor): boolean {
  const role = handoffRole(shipment, step);
  if (actor.role !== role) return false;
  return role === 'company' ? String(shipment.supplierCompanyId) === actor.companyId
    : String(shipment.customerId ?? '') === actor.id;
}

export function handoffConfirmedBy(shipment: HandoffShipment, step: HandoffStep, actor: HandoffActor): boolean {
  const handoff = handoffProof(shipment, step)?.handoff;
  return !!handoff?.confirmedAt && handoff.confirmedByUserId === actor.id && isHandoffActor(shipment, step, actor);
}

/** A carrier report holds the current status until the right account confirms the physical handoff. */
export function prepareCarrierProgressUpdate(current: DeliveryShipment, input: DeliveryProgressInput, at: string): Partial<DeliveryShipment> | null {
  const changes = prepareDeliveryProgressUpdate(current, input, at);
  if (!changes || (input.status !== 'picked_up' && input.status !== 'delivered') || !handoffRole(current, input.status)) return changes;
  if (pendingEquipmentHandoff(current)) return null;
  const key = input.status === 'picked_up' ? 'pickupProof' : 'deliveryProof';
  const proof = changes[key]!;
  return {
    [key]: { ...proof, handoff: { location: changes.trackingHistory?.at(-1)?.location ?? null } },
    updatedAt: at,
  };
}

export function prepareHandoffConfirmation(current: DeliveryShipment, step: HandoffStep, actor: HandoffActor, at: string): Partial<DeliveryShipment> | null {
  if (pendingEquipmentHandoff(current) !== step || !isHandoffActor(current, step, actor)) return null;
  const key = step === 'picked_up' ? 'pickupProof' : 'deliveryProof';
  const proof = current[key]!;
  const handoff = proof.handoff!;
  return {
    status: step,
    [key]: { ...proof, handoff: { ...handoff, confirmedAt: at, confirmedByUserId: actor.id } },
    ...(step === 'picked_up' ? { pickedUpAt: proof.capturedAt } : { deliveredAt: proof.capturedAt }),
    trackingHistory: [...current.trackingHistory, { status: step, at, note: proof.notes, location: handoff.location }],
    updatedAt: at,
  };
}

export function listShipmentsForBooking(values: readonly unknown[], bookingId: string): DeliveryShipment[] {
  if (!bookingId.trim()) return [];
  return values.map(normalizeDeliveryShipment).filter((item): item is DeliveryShipment =>
    !!item && item.sourceType === 'booking' && String(item.bookingId ?? '') === bookingId.trim());
}
