/**
 * Delivery provider operations (DFD SP57, SP61, SP62, SP67, SP68 / ED06). Pure rules: no HTTP, no Angular.
 *
 * - SP57 fleet: vehicles are records { recordType: 'vehicle' } on the shared /deliveries resource. Payload and volume are required
 *   and never inferred ("No inferred payload", "Reject missing specs").
 * - SP61 match: a vehicle matches a shipment only when the supplier gave the cargo size and the vehicle carries it, and the vehicle
 *   has no other trip that day. Distance is never guessed: the fee is the contract's fee per leg.
 * - SP62 accept: the provider accepts (reserves a vehicle and pickup time) or declines with a reason. A conflict proposes the free
 *   vehicles instead.
 * - SP67 replan: after an exception the provider proposes a new time and/or vehicle. A change of day is material and waits for the
 *   customer's approval; a rejection or "no alternative" is escalated to the admin.
 * - SP68 / ED06 settlement: a statement of delivered legs. Each shipment appears once ("No duplicate charge"); a missing or changed
 *   fee holds the leg ("Mismatch: hold settlement"). Nothing is paid out: the recorded settlement is a mock record. Rental deposits
 *   are never part of it.
 */

export interface FleetVehicle {
  id: string;
  deliveryProviderCompanyId: string;
  type: string;
  plateNumber: string;
  model: string;
  color: string;
  payloadKg: number;
  volumeM3: number;
  active: boolean;
  /** The one driver permanently assigned to this vehicle (Phase 1 simplification: no per-shipment driver typing). */
  driverName: string;
  driverPhone: string;
  createdAt: string;
}

export interface VehicleDraft {
  type: string;
  plateNumber: string;
  model: string;
  color: string;
  payloadKg: number | null;
  volumeM3: number | null;
  driverName: string;
  driverPhone: string;
}

export interface Cargo {
  weightKg: number;
  volumeM3: number;
}

export interface TripReservation {
  vehicleId: string;
  plateNumber: string;
  scheduledPickupAt: string;
  acceptedAt: string;
}

export interface Replan {
  newEta: string;
  vehicleId: string | null;
  note: string;
  material: boolean;
  status: 'awaiting-customer' | 'approved' | 'rejected' | 'escalated';
  proposedAt: string;
  respondedAt?: string;
}

type Row = Record<string, unknown>;

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const text = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const dayOf = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : '');

// ---- SP57 fleet --------------------------------------------------------------------------------------------------------

export function vehicleProblems(draft: VehicleDraft, fleet: readonly FleetVehicle[]): string[] {
  const problems: string[] = [];
  if (!draft.type.trim()) problems.push('Enter the vehicle type.');
  if (!draft.plateNumber.trim()) problems.push('Enter the plate number.');
  if (!draft.model.trim()) problems.push('Enter the vehicle model.');
  if (!positive(draft.payloadKg)) problems.push('Enter the payload in kg (from the vehicle documents).');
  if (!positive(draft.volumeM3)) problems.push('Enter the cargo volume in cubic metres.');
  if (!draft.driverName.trim()) problems.push('Enter the driver name.');
  if (!draft.driverPhone.trim()) problems.push('Enter the driver phone.');
  const plate = draft.plateNumber.trim().toUpperCase();
  if (plate && fleet.some((v) => v.plateNumber.trim().toUpperCase() === plate)) problems.push('A vehicle with this plate number is already in your fleet.');
  return problems;
}

export function buildVehicle(draft: VehicleDraft, providerId: string, at: string): Row {
  return {
    recordType: 'vehicle', deliveryProviderCompanyId: providerId, type: draft.type.trim(), plateNumber: draft.plateNumber.trim().toUpperCase(),
    model: draft.model.trim(), color: draft.color.trim(), payloadKg: draft.payloadKg, volumeM3: draft.volumeM3, active: true,
    driverName: draft.driverName.trim(), driverPhone: draft.driverPhone.trim(), createdAt: at,
  };
}

export function normalizeVehicle(row: unknown): FleetVehicle | null {
  const r = row && typeof row === 'object' ? (row as Row) : null;
  if (!r || r['recordType'] !== 'vehicle' || !text(r['id']) || !text(r['deliveryProviderCompanyId']) || !text(r['plateNumber'])) return null;
  if (!positive(r['payloadKg']) || !positive(r['volumeM3'])) return null; // a vehicle without specs is never offered for a trip
  return {
    id: text(r['id']), deliveryProviderCompanyId: text(r['deliveryProviderCompanyId']), type: text(r['type']), plateNumber: text(r['plateNumber']),
    model: text(r['model']), color: text(r['color']), payloadKg: r['payloadKg'] as number, volumeM3: r['volumeM3'] as number, active: r['active'] !== false,
    driverName: text(r['driverName']), driverPhone: text(r['driverPhone']), createdAt: text(r['createdAt']),
  };
}

/**
 * Simplified fleet (approved 2026-12-11): active vehicles with a driver on file are the only ones ever offered for
 * a trip. An active vehicle with no driver saved yet is not a valid configuration - never auto-assigned, never
 * offered as a fallback either.
 */
export function configuredFleet(fleet: readonly FleetVehicle[]): FleetVehicle[] {
  return fleet.filter((v) => v.active && v.driverName.trim() && v.driverPhone.trim());
}

/** The one default vehicle: the oldest configured vehicle, deterministically - not a fleet-management list. */
export function predefinedVehicle(fleet: readonly FleetVehicle[]): FleetVehicle | null {
  return [...configuredFleet(fleet)].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
}

// ---- SP61 match --------------------------------------------------------------------------------------------------------

export function cargoOf(shipment: Row): Cargo | null {
  const c = shipment['cargo'] as Row | null | undefined;
  return c && positive(c['weightKg']) && positive(c['volumeM3']) ? { weightKg: c['weightKg'] as number, volumeM3: c['volumeM3'] as number } : null;
}

/** Cargo given by the supplier when requesting a shipment: both numbers or nothing. */
export function cargoProblem(weightKg: number | null, volumeM3: number | null): string {
  if (weightKg === null && volumeM3 === null) return '';
  return positive(weightKg) && positive(volumeM3) ? '' : 'Enter both the cargo weight and volume, or leave both empty.';
}

const ACTIVE_TRIP = (s: Row) => !['failed', 'cancelled', 'delivered'].includes(String(s['status']));

/** Vehicles that already have a trip on that day (other shipments only). */
export function busyVehicleIds(shipments: readonly Row[], day: string, exceptShipmentId: string): Set<string> {
  const busy = new Set<string>();
  for (const s of shipments) {
    if (s['recordType'] !== 'shipment' || String(s['id']) === exceptShipmentId || !ACTIVE_TRIP(s)) continue;
    const trip = s['trip'] as TripReservation | null | undefined;
    if (trip?.vehicleId && dayOf(trip.scheduledPickupAt) === day) busy.add(String(trip.vehicleId));
  }
  return busy;
}

export interface VehicleMatch {
  cargoKnown: boolean;
  candidates: FleetVehicle[];
  /** Empty when there are candidates. */
  reason: string;
}

export function matchVehicles(shipment: Row, fleet: readonly FleetVehicle[], shipments: readonly Row[], pickupAt: string): VehicleMatch {
  const day = dayOf(pickupAt);
  if (!day) return { cargoKnown: !!cargoOf(shipment), candidates: [], reason: 'Choose a pickup date and time.' };
  const busy = busyVehicleIds(shipments, day, String(shipment['id']));
  const free = fleet.filter((v) => v.active && !busy.has(v.id));
  const cargo = cargoOf(shipment);
  if (!cargo) {
    return free.length
      ? { cargoKnown: false, candidates: free, reason: '' }
      : { cargoKnown: false, candidates: [], reason: 'No vehicle of your fleet is free on that day.' };
  }
  const fit = free.filter((v) => v.payloadKg >= cargo.weightKg && v.volumeM3 >= cargo.volumeM3);
  if (fit.length) return { cargoKnown: true, candidates: fit, reason: '' };
  return { cargoKnown: true, candidates: [], reason: free.length ? 'No free vehicle can carry this cargo. Decline the trip or propose another day.' : 'No vehicle of your fleet is free on that day.' };
}

// ---- SP62 accept / decline ---------------------------------------------------------------------------------------------

export function acceptProblem(shipment: Row, providerId: string, vehicle: FleetVehicle | null, match: VehicleMatch): string {
  if (String(shipment['deliveryProviderCompanyId']) !== providerId) return 'This shipment is not assigned to your company.';
  if (shipment['status'] !== 'pending') return 'Only a pending shipment can be accepted.';
  if (shipment['trip']) return 'This trip is already accepted.';
  if (!vehicle || vehicle.deliveryProviderCompanyId !== providerId) return 'Choose a vehicle from your fleet.';
  if (!match.candidates.some((v) => v.id === vehicle.id)) return match.reason || 'This vehicle is not free or cannot carry the cargo.';
  return '';
}

/**
 * `requestedBy` is the shipment's own `estimatedDeliveryAt` (the customer's requested date for this leg, when the
 * source transaction recorded one) - absent for a legacy shipment or a source that never had one, never fabricated,
 * and then skipped here exactly as before. A delivery leg must be picked up by that date; a return leg, which
 * collects an item the customer still has, must not be picked up before it.
 */
export function pickupProblem(pickupAt: string, now: Date, requestedBy?: string | null, legType: 'delivery' | 'return' = 'delivery'): string {
  const t = Date.parse(pickupAt);
  if (!Number.isFinite(t)) return 'Choose a pickup date and time.';
  if (t < now.getTime()) return 'The pickup time is in the past.';
  if (requestedBy) {
    const deadline = Date.parse(requestedBy);
    if (Number.isFinite(deadline)) {
      if (legType === 'delivery' && t > deadline) return 'The pickup time is after the customer\'s requested delivery date.';
      if (legType === 'return' && t < deadline) return 'The pickup time is before the customer\'s requested return date.';
    }
  }
  return '';
}

export function buildTrip(vehicle: FleetVehicle, pickupAt: string, at: string): TripReservation {
  return { vehicleId: vehicle.id, plateNumber: vehicle.plateNumber, scheduledPickupAt: new Date(pickupAt).toISOString(), acceptedAt: at };
}

export function declineProblem(shipment: Row, providerId: string, reason: string): string {
  if (String(shipment['deliveryProviderCompanyId']) !== providerId) return 'This shipment is not assigned to your company.';
  if (shipment['status'] !== 'pending') return 'Only a pending shipment can be declined.';
  if (!reason.trim()) return 'Give a reason so the supplier can arrange another carrier.';
  return reason.trim().length > 500 ? 'The reason is too long (500 characters at most).' : '';
}

// ---- SP67 replan -------------------------------------------------------------------------------------------------------

/** The day the customer currently expects the shipment: the estimate, else the accepted pickup day. */
export function plannedDay(shipment: Row): string {
  const trip = shipment['trip'] as TripReservation | null | undefined;
  return dayOf(text(shipment['estimatedDeliveryAt'])) || dayOf(trip?.scheduledPickupAt ?? '');
}

export function replanProblem(shipment: Row, providerId: string, newEta: string, note: string, now: Date): string {
  if (String(shipment['deliveryProviderCompanyId']) !== providerId) return 'This shipment is not assigned to your company.';
  const exception = shipment['exception'] as Row | null | undefined;
  if (!exception?.['reason'] || exception['resolved'] === true) return 'A replan is proposed only for a shipment with an open exception.';
  if (['delivered', 'cancelled'].includes(String(shipment['status']))) return 'This shipment is already closed.';
  const current = shipment['replan'] as Replan | null | undefined;
  if (current?.status === 'awaiting-customer') return 'A replan is already waiting for the customer.';
  const t = Date.parse(newEta);
  if (!Number.isFinite(t)) return 'Choose the new delivery date and time.';
  if (t < now.getTime()) return 'The new delivery time is in the past.';
  if (!note.trim()) return 'Explain the new plan to the customer.';
  return note.trim().length > 500 ? 'The explanation is too long (500 characters at most).' : '';
}

/** A change of delivery day (or a first date where there was none) is material: the customer must approve it. */
export function buildReplan(shipment: Row, newEta: string, vehicleId: string | null, note: string, at: string): Replan {
  const before = plannedDay(shipment);
  const material = !before || before !== dayOf(new Date(newEta).toISOString());
  return { newEta: new Date(newEta).toISOString(), vehicleId, note: note.trim(), material, status: material ? 'awaiting-customer' : 'approved', proposedAt: at, ...(material ? {} : { respondedAt: at }) };
}

export function replanResponseProblem(shipment: Row, customerId: string): string {
  if (String(shipment['customerId'] ?? '') !== customerId) return 'This delivery does not belong to your account.';
  const replan = shipment['replan'] as Replan | null | undefined;
  return replan?.status === 'awaiting-customer' ? '' : 'There is no delivery change waiting for your answer.';
}

/** The fields written when a replan takes effect (approved by the customer, or not material). The exception is closed with a note. */
export function applyReplan(shipment: Row, replan: Replan, by: string, at: string): Row {
  const exception = (shipment['exception'] ?? {}) as Row;
  const history = Array.isArray(shipment['trackingHistory']) ? (shipment['trackingHistory'] as Row[]) : [];
  return {
    replan: { ...replan, status: 'approved', respondedAt: replan.respondedAt ?? at },
    estimatedDeliveryAt: replan.newEta,
    exception: { ...exception, resolved: true, resolution: `Replanned for ${replan.newEta.slice(0, 16).replace('T', ' ')}: ${replan.note}`, resolvedAt: at, resolvedBy: by },
    trackingHistory: [...history, { status: String(shipment['status']), at, note: `New plan: ${replan.note}`, location: null }],
    updatedAt: at,
  };
}

// ---- SP68 / ED06 settlement --------------------------------------------------------------------------------------------

export interface SettlementLine {
  shipmentId: string;
  shipmentNumber: string;
  contractId: string;
  fee: number | null;
  payer: string;
  status: 'ready' | 'held' | 'settled';
  reason: string;
}

export interface SettlementStatement {
  lines: SettlementLine[];
  readyTotal: number;
  heldCount: number;
  byPayer: Record<string, number>;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function settledShipmentIds(rows: readonly Row[], providerId: string): Set<string> {
  const ids = new Set<string>();
  for (const r of rows) {
    if (r['recordType'] !== 'settlement' || String(r['deliveryProviderCompanyId']) !== providerId) continue;
    for (const id of Array.isArray(r['shipmentIds']) ? r['shipmentIds'] : []) ids.add(String(id));
  }
  return ids;
}

export function settlementStatement(rows: readonly Row[], providerId: string): SettlementStatement {
  const contracts = new Map(rows.filter((r) => r['recordType'] === 'contract').map((c) => [String(c['id']), c]));
  const settled = settledShipmentIds(rows, providerId);
  const seen = new Set<string>();
  const lines: SettlementLine[] = [];
  for (const s of rows) {
    if (s['recordType'] !== 'shipment' || s['status'] !== 'delivered' || String(s['deliveryProviderCompanyId']) !== providerId) continue;
    const id = String(s['id']);
    if (seen.has(id)) continue; // the same shipment is never listed twice
    seen.add(id);
    const contract = contracts.get(String(s['contractId'] ?? ''));
    const fee = typeof s['deliveryFee'] === 'number' ? (s['deliveryFee'] as number) : null;
    const base = { shipmentId: id, shipmentNumber: text(s['shipmentNumber']) || id, contractId: text(s['contractId']), fee, payer: text(s['feePayer']) || text(contract?.['feePayer']) };
    let reason = '';
    if (settled.has(id)) { lines.push({ ...base, status: 'settled', reason: '' }); continue; }
    if (s['quoteStatus'] === 'pending' || fee === null) reason = 'The fee for this leg was never quoted.';
    else if (!contract) reason = 'The contract of this leg cannot be found.';
    else if (typeof contract['feePerLeg'] === 'number' && contract['feePerLeg'] !== fee) reason = 'The leg fee differs from the contract fee.';
    else if (!base.payer) reason = 'The contract does not say who pays the fee.';
    lines.push({ ...base, status: reason ? 'held' : 'ready', reason });
  }
  const ready = lines.filter((l) => l.status === 'ready');
  const byPayer: Record<string, number> = {};
  for (const l of ready) byPayer[l.payer] = round3((byPayer[l.payer] ?? 0) + (l.fee ?? 0));
  return { lines, readyTotal: round3(ready.reduce((sum, l) => sum + (l.fee ?? 0), 0)), heldCount: lines.filter((l) => l.status === 'held').length, byPayer };
}

/** The mock settlement record. Only "ready" lines; nothing is paid out. */
export function buildSettlement(statement: SettlementStatement, providerId: string, adminId: string, at: string): Row | null {
  const ready = statement.lines.filter((l) => l.status === 'ready');
  if (!ready.length) return null;
  return {
    recordType: 'settlement', deliveryProviderCompanyId: providerId, shipmentIds: ready.map((l) => l.shipmentId), total: statement.readyTotal,
    byPayer: statement.byPayer, currency: 'JOD', mock: true, recordedBy: adminId, createdAt: at,
  };
}
