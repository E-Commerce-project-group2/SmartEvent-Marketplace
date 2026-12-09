export type DeliveryIdentifier = string | number;
export type DeliveryStatus = 'pending' | 'assigned' | 'picked_up' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';

export interface DeliveryLocation { city?: string; lat?: number; lng?: number; }
export interface DeliveryParty { name: string; phone: string; address: string; city: string; lat?: number; lng?: number; }
export interface DeliveryVehicle { type: string; plateNumber: string; model: string; color: string; make?: string; }
export interface DeliveryDriver { id?: DeliveryIdentifier; name: string; phone: string; rating?: number; }
export interface DeliveryProof { photoUrl?: string | null; signatureUrl?: string | null; notes: string; capturedAt: string; }
export interface DeliveryTrackingEntry { status: string; at: string; note: string; location: DeliveryLocation | null; }
export interface DeliveryShipment {
  id: string;
  shipmentNumber: string;
  sourceType?: 'order' | 'rental';
  orderId?: DeliveryIdentifier | null;
  rentalId?: DeliveryIdentifier | null;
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
  return { notes: text(item['notes']), capturedAt, photoUrl: text(item['photoUrl']) || null, signatureUrl: text(item['signatureUrl']) || null };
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
  if (!id || !shipmentNumber || !statuses.includes(status) || !['delivery', 'return'].includes(legType)
      || providerId === undefined || providerId === null || supplierId === undefined || supplierId === null || !pickup || !dropoff) return null;
  const exceptionValue = record(item['exception']);
  const exception = exceptionValue && text(exceptionValue['reason']) ? {
    code: text(exceptionValue['code']) || 'DELIVERY_EXCEPTION', reason: text(exceptionValue['reason']),
    reportedAt: text(exceptionValue['reportedAt']), resolved: exceptionValue['resolved'] === true,
  } : null;
  return {
    id, shipmentNumber,
    ...(item['sourceType'] === 'order' || item['sourceType'] === 'rental' ? { sourceType: item['sourceType'] } : {}),
    orderId: (item['orderId'] as DeliveryIdentifier | null | undefined) ?? null,
    rentalId: (item['rentalId'] as DeliveryIdentifier | null | undefined) ?? null,
    legType: legType as DeliveryShipment['legType'], supplierCompanyId: supplierId as DeliveryIdentifier,
    deliveryProviderCompanyId: providerId as DeliveryIdentifier,
    deliveryServiceId: (item['deliveryServiceId'] as DeliveryIdentifier | null | undefined) ?? null,
    contractId: (item['contractId'] as DeliveryIdentifier | null | undefined) ?? null,
    customerId: (item['customerId'] as DeliveryIdentifier | null | undefined) ?? null,
    status: status as DeliveryStatus, pickup, dropoff, vehicle: vehicle(item['vehicle']), driver: driver(item['driver']),
    scheduledPickupAt: text(item['scheduledPickupAt']) || null, pickedUpAt: text(item['pickedUpAt']) || null,
    estimatedDeliveryAt: text(item['estimatedDeliveryAt']) || null, deliveredAt: text(item['deliveredAt']) || null,
    deliveryFee: typeof item['deliveryFee'] === 'number' ? item['deliveryFee'] : 0,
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

export function prepareDeliveryProgressUpdate(current: DeliveryShipment, input: DeliveryProgressInput, at: string): Partial<DeliveryShipment> | null {
  if (!transitions[current.status]?.includes(input.status) || input.status === current.status) return null;
  const note = text(input.note);
  if (!note) return null;
  if (input.status === 'assigned' && (!vehicle(input.vehicle) || !driver(input.driver))) return null;

  const location = text(input.location) ? { city: text(input.location) } : null;
  const patch: Partial<DeliveryShipment> = {
    status: input.status,
    updatedAt: at,
    trackingHistory: [...current.trackingHistory, { status: input.status, at, note, location }],
  };
  if (input.status === 'assigned') { patch.vehicle = vehicle(input.vehicle); patch.driver = driver(input.driver); }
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
