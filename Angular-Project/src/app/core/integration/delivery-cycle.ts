/**
 * DEL-01 / DEL-02 / CART-08 rules for the /deliveries resource (one resource, two record types):
 * - recordType 'contract': an agreement between a supplier company and a Delivery provider company, for some governorates.
 *   Two-sided (DFD ED02, SP58–SP59): the supplier proposes, the provider accepts or declines; either party can end an active contract;
 *   the supplier can withdraw a proposal. Only 'active' contracts are used for shipments. Older records saved directly as 'active' stay valid.
 * - recordType 'shipment': one leg (delivery or return) of exactly ONE order or ONE rental. orderId and rentalId never coexist.
 * Delivery fee payer (approved by Tariq, 2026-12-09): the customer pays by default. A contract may say 'supplier' (supplier-paid; the
 * customer is charged 0) and a confirmed fee of 0 is free delivery. The carrier's cost (feePerLeg) is kept apart from what the customer
 * is charged. Each leg (outbound delivery, return) is quoted on its own. An unknown fee stays 'pending', never 0.
 * Signatures (approved by Tariq, 2026-12-09): the supplier draws a signature when proposing and the provider when accepting
 * (e-signature/drawn-signature.ts). Older contracts without signatures stay valid.
 */
import { normalizeDrawnSignature } from './e-signature/drawn-signature';
import type { DrawnSignature } from './e-signature/drawn-signature';

export interface DeliveryContract {
  id: string;
  recordType: 'contract';
  supplierCompanyId: string;
  deliveryProviderCompanyId: string;
  status: ContractStatus;
  serviceAreas: string[];
  /** Flat fee per leg in JOD agreed in the contract; null = to be quoted by the provider. */
  feePerLeg: number | null;
  feePayer: 'customer' | 'supplier' | null;
  createdAt: string;
  respondedAt?: string;
  endedAt?: string;
  endedBy?: 'supplier' | 'provider';
  endReason?: string;
  /** Drawn by the supplier when proposing. */
  supplierSignature?: DrawnSignature;
  /** Drawn by the provider when accepting. */
  providerSignature?: DrawnSignature;
}

export type ContractStatus = 'proposed' | 'active' | 'declined' | 'withdrawn' | 'ended';
const CONTRACT_STATUSES: readonly ContractStatus[] = ['proposed', 'active', 'declined', 'withdrawn', 'ended'];
export type ContractAction = 'accept' | 'decline' | 'withdraw' | 'end';

export interface ProviderCandidate {
  id: string;
  status: string;
  companyType?: string;
  serviceCategoryId?: string | null;
  serviceAreas?: string[];
}

/** An eligible Delivery provider: an approved service provider whose one category is the Delivery category (by API id). */
export function isEligibleDeliveryProvider(c: ProviderCandidate | null | undefined, deliveryCategoryId: string | null): boolean {
  return !!c && !!deliveryCategoryId && c.status === 'approved' && c.companyType === 'service_provider' && String(c.serviceCategoryId) === String(deliveryCategoryId);
}

export function normalizeContract(v: unknown): DeliveryContract | null {
  const r = v as Record<string, unknown>;
  if (!r || r['recordType'] !== 'contract' || !r['id'] || r['supplierCompanyId'] == null || r['deliveryProviderCompanyId'] == null) return null;
  if (!CONTRACT_STATUSES.includes(r['status'] as ContractStatus)) return null;
  const areas = Array.isArray(r['serviceAreas']) ? (r['serviceAreas'] as unknown[]).filter((a): a is string => typeof a === 'string' && !!a.trim()) : [];
  const fee = typeof r['feePerLeg'] === 'number' && Number.isFinite(r['feePerLeg']) && r['feePerLeg'] >= 0 ? r['feePerLeg'] : null;
  const payer = r['feePayer'] === 'customer' || r['feePayer'] === 'supplier' ? r['feePayer'] : null;
  const supplierSignature = normalizeDrawnSignature(r['supplierSignature']);
  const providerSignature = normalizeDrawnSignature(r['providerSignature']);
  return {
    id: String(r['id']), recordType: 'contract', supplierCompanyId: String(r['supplierCompanyId']), deliveryProviderCompanyId: String(r['deliveryProviderCompanyId']),
    status: r['status'] as DeliveryContract['status'], serviceAreas: areas, feePerLeg: fee, feePayer: payer, createdAt: String(r['createdAt'] ?? ''),
    ...(typeof r['respondedAt'] === 'string' ? { respondedAt: r['respondedAt'] } : {}),
    ...(typeof r['endedAt'] === 'string' ? { endedAt: r['endedAt'] } : {}),
    ...(r['endedBy'] === 'supplier' || r['endedBy'] === 'provider' ? { endedBy: r['endedBy'] } : {}),
    ...(typeof r['endReason'] === 'string' ? { endReason: r['endReason'] } : {}),
    ...(supplierSignature ? { supplierSignature } : {}),
    ...(providerSignature ? { providerSignature } : {}),
  };
}

export function contractProblem(input: { supplierCompanyId: string; provider: ProviderCandidate | null; deliveryCategoryId: string | null; serviceAreas: string[]; feePerLeg: number | null; feePayer: string | null }, existing: readonly DeliveryContract[]): string {
  if (!isEligibleDeliveryProvider(input.provider, input.deliveryCategoryId)) return 'The provider must be an approved company in the Delivery category.';
  if (String(input.provider!.id) === String(input.supplierCompanyId)) return 'A company cannot contract itself.';
  const areas = input.serviceAreas.filter((a) => a.trim());
  if (!areas.length) return 'Choose at least one governorate.';
  const covered = new Set(input.provider!.serviceAreas ?? []);
  const outside = areas.filter((a) => !covered.has(a));
  if (outside.length) return `The provider does not cover ${outside.join(', ')}.`;
  if (input.feePerLeg !== null && !(Number.isFinite(input.feePerLeg) && input.feePerLeg >= 0)) return 'The fee must be zero or more, or left empty to be quoted.';
  if (input.feePayer !== null && input.feePayer !== 'customer' && input.feePayer !== 'supplier') return 'Choose who pays the delivery fee.';
  if (existing.some((c) => (c.status === 'active' || c.status === 'proposed') && c.supplierCompanyId === String(input.supplierCompanyId) && c.deliveryProviderCompanyId === String(input.provider!.id))) {
    return 'An active contract with this provider already exists.';
  }
  return '';
}

/**
 * The only allowed contract moves. Returns the fields to save, or throws with the reason.
 * accept/decline: provider, from 'proposed'. withdraw: supplier, from 'proposed'. end: either party, from 'active', reason required.
 */
export function contractTransition(contract: DeliveryContract, actor: 'supplier' | 'provider', action: ContractAction, reason = '', now = new Date()): Partial<DeliveryContract> {
  const at = now.toISOString();
  if (action === 'accept' || action === 'decline') {
    if (actor !== 'provider') throw new Error('Only the delivery provider can accept or decline a contract proposal.');
    if (contract.status !== 'proposed') throw new Error('This contract is no longer waiting for an answer.');
    return { status: action === 'accept' ? 'active' : 'declined', respondedAt: at };
  }
  if (action === 'withdraw') {
    if (actor !== 'supplier') throw new Error('Only the supplier can withdraw a contract proposal.');
    if (contract.status !== 'proposed') throw new Error('This contract is no longer waiting for an answer.');
    return { status: 'withdrawn', respondedAt: at };
  }
  if (contract.status !== 'active') throw new Error('Only an active contract can be ended.');
  const note = reason.trim();
  if (!note) throw new Error('Give a reason for ending the contract.');
  if (note.length > 500) throw new Error('The reason can be at most 500 characters.');
  return { status: 'ended', endedAt: at, endedBy: actor, endReason: note };
}

/** The active contract that covers a governorate (the first one, oldest first, so the choice is stable). */
export function visibleContractsByCompany(contracts: readonly DeliveryContract[], companyId: (contract: DeliveryContract) => string): DeliveryContract[] {
  const latest = new Map<string, DeliveryContract>();
  const newestFirst = [...contracts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const contract of newestFirst) {
    const id = companyId(contract);
    const shown = latest.get(id);
    const current = contract.status === 'active' || contract.status === 'proposed';
    const shownIsCurrent = shown?.status === 'active' || shown?.status === 'proposed';
    if (!shown || (current && !shownIsCurrent)) latest.set(id, contract);
  }
  return [...latest.values()];
}

export function contractFor(contracts: readonly DeliveryContract[], supplierCompanyId: string, governorate: string): DeliveryContract | null {
  return [...contracts].filter((c) => c.status === 'active' && c.supplierCompanyId === String(supplierCompanyId) && c.serviceAreas.includes(governorate))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
}

/**
 * The current active contract between this exact supplier and provider pair covering the governorate (never a
 * different provider). Used by the rental-return contract-consistency fix (approved 2026-12-11): a return leg whose
 * original outbound contract has since ended falls back to this, instead of to any arbitrary active contract.
 */
export function contractForProvider(contracts: readonly DeliveryContract[], supplierCompanyId: string, providerCompanyId: string, governorate: string): DeliveryContract | null {
  return [...contracts].filter((c) => c.status === 'active' && c.supplierCompanyId === String(supplierCompanyId)
    && c.deliveryProviderCompanyId === String(providerCompanyId) && c.serviceAreas.includes(governorate))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
}

export type LegQuote =
  | { quoteStatus: 'quoted'; fee: number; feePayer: 'customer' | 'supplier'; contractId: string; carrierCost: number; customerCharge: number }
  | { quoteStatus: 'pending'; fee: null; feePayer: null; contractId: string | null; reason: string };

/** CART-08: a fee is only 'quoted' when the contract states the amount; without a payer the customer pays (approved default). */
export function quoteLeg(contract: DeliveryContract | null): LegQuote {
  if (!contract) return { quoteStatus: 'pending', fee: null, feePayer: null, contractId: null, reason: 'No active delivery contract covers this address.' };
  if (contract.feePerLeg === null) return { quoteStatus: 'pending', fee: null, feePayer: null, contractId: contract.id, reason: 'The provider has not quoted a fee yet.' };
  const payer = contract.feePayer ?? 'customer';
  return { quoteStatus: 'quoted', fee: contract.feePerLeg, feePayer: payer, contractId: contract.id, carrierCost: contract.feePerLeg, customerCharge: payer === 'customer' ? contract.feePerLeg : 0 };
}

/** What the customer owes for delivery: null while any leg is pending (unknown is not zero); supplier-paid legs never reach the customer. */
export function customerDeliveryCharge(quotes: readonly LegQuote[]): number | null {
  if (quotes.some((q) => q.quoteStatus === 'pending')) return null;
  return Math.round(quotes.reduce((s, q) => s + (q.quoteStatus === 'quoted' ? q.customerCharge * 1000 : 0), 0)) / 1000;
}

export interface ShipmentSource {
  /** 'booking' (DFD SP21): a service provider's delivery leg for a confirmed service booking, e.g. decoration or setup materials. */
  type: 'order' | 'rental' | 'booking';
  id: string;
  supplierCompanyId: string;
  customerId: string;
  status: string;
  dropoff: { name: string; phone: string; address: string; city: string };
  /**
   * The customer's own requested date/time for this leg - order.delivery.expectedDate, rental.delivery.deliveryDate
   * or .returnDate (whichever the leg is), or the service booking's own schedule.date/startTime. Read from existing
   * fields only, never computed or guessed; null/absent when the source never recorded one (including every legacy
   * record from before this existed).
   */
  requestedAt?: string | null;
}

/** States (from Yaqeen's order/rental flows) in which a leg may be requested: only after the supplier accepted. */
export const SHIPPABLE: Record<'order:delivery' | 'rental:delivery' | 'rental:return' | 'booking:delivery', readonly string[]> = {
  'order:delivery': ['confirmed', 'shipped'],
  'booking:delivery': ['confirmed'],
  'rental:delivery': ['approved'],
  'rental:return': ['delivered', 'overdue'],
};

const SOURCE_KEY = { order: 'orderId', rental: 'rentalId', booking: 'bookingId' } as const;

/** Governorate of a service booking: its location city when that is a governorate name, otherwise unknown (never guessed). */
export function governorateOfCity(city: string | null | undefined, governorates: readonly string[]): string {
  const c = String(city ?? '').trim().toLowerCase();
  return governorates.find((g) => g.toLowerCase() === c) ?? '';
}

/** A normalized key for matching a free-text city name: trimmed, lower-cased, inner whitespace collapsed to one space. */
function cityKey(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * A city -> governorate lookup built from addresses that already carry both (companies' own addresses, which are
 * governorate-validated at registration - registration.models.ts). Not a new dataset: a derived index over data the
 * project already has. The first governorate seen for a city wins; a city with no governorate is skipped.
 */
export function cityGovernorateIndex(addresses: readonly { city: string; governorate: string }[]): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const a of addresses) {
    const key = cityKey(a.city);
    if (key && a.governorate && !map.has(key)) map.set(key, a.governorate);
  }
  return map;
}

/**
 * Resolves a governorate for a free-text destination city: an exact governorate name first (governorateOfCity),
 * then the known-cities index built from existing location data elsewhere in the project (cityGovernorateIndex).
 * Never falls back to the requesting company's own governorate - the destination can be anywhere. Unknown stays
 * unknown rather than guessed.
 */
export function resolveGovernorate(city: string | null | undefined, governorates: readonly string[], knownCities: ReadonlyMap<string, string>): string {
  const exact = governorateOfCity(city, governorates);
  if (exact) return exact;
  const key = cityKey(String(city ?? ''));
  return key ? (knownCities.get(key) ?? '') : '';
}

export function shipmentProblem(source: ShipmentSource, legType: 'delivery' | 'return', contract: DeliveryContract | null, existing: readonly Record<string, unknown>[]): string {
  if (legType === 'return' && source.type !== 'rental') return 'Only a rental has a return leg.';
  if (!SHIPPABLE[`${source.type}:${legType}` as keyof typeof SHIPPABLE].includes(source.status)) return `A ${legType} leg cannot be requested for a ${source.type} in status "${source.status}".`;
  if (!contract || contract.status !== 'active' || contract.supplierCompanyId !== String(source.supplierCompanyId)) return 'No active delivery contract covers this address.';
  if (!source.dropoff.address.trim() || !source.dropoff.city.trim()) return 'The delivery address is incomplete.';
  const key = SOURCE_KEY[source.type];
  const dup = existing.some((s) => s['recordType'] === 'shipment' && String(s[key] ?? '') === source.id && s['legType'] === legType && !['failed', 'cancelled'].includes(String(s['status'])));
  return dup ? `A ${legType} shipment already exists for this ${source.type}.` : '';
}

/** `cargo` (optional, DFD SP61): weight and volume given by the supplier, used by the provider to match a vehicle. Never guessed. */
export function buildShipment(source: ShipmentSource, legType: 'delivery' | 'return', contract: DeliveryContract, pickup: ShipmentSource['dropoff'], quote: LegQuote, at: string, number: string, cargo: { weightKg: number; volumeM3: number } | null = null, requestedPickupAt: string | null = null): Record<string, unknown> {
  const [from, to] = legType === 'delivery' ? [pickup, source.dropoff] : [source.dropoff, pickup];
  return {
    recordType: 'shipment', shipmentNumber: number, sourceType: source.type,
    // exactly one transaction: the other id is not written at all
    [SOURCE_KEY[source.type]]: source.id,
    legType, supplierCompanyId: source.supplierCompanyId, deliveryProviderCompanyId: contract.deliveryProviderCompanyId, contractId: contract.id,
    customerId: source.customerId, status: 'pending', pickup: { ...from }, dropoff: { ...to }, vehicle: null, driver: null,
    deliveryFee: quote.quoteStatus === 'quoted' ? quote.fee : null, feePayer: quote.feePayer, quoteStatus: quote.quoteStatus, currency: 'JOD',
    // The customer's own requested date for this leg (reuses the existing estimatedDeliveryAt field; see ShipmentSource.requestedAt) - never fabricated, null when the source never had one.
    estimatedDeliveryAt: source.requestedAt ?? null,
    // The supplier's own chosen pickup time (approved 2026-12-11) - never fabricated, null until the supplier adds one; the provider only confirms it, never types a new one.
    requestedPickupAt,
    trackingHistory: [{ status: 'pending', at, note: 'Shipment requested by the supplier.', location: null }], createdAt: at, updatedAt: at,
    ...(cargo ? { cargo: { weightKg: cargo.weightKg, volumeM3: cargo.volumeM3 } } : {}),
  };
}
