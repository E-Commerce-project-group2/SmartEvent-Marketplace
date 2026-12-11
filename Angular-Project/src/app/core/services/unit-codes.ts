import { holdWindow } from '../integration/equipment-calendar';
import type { Product } from '../models/product.model';

/**
 * INV-05 QR tracking (option C of PROPOSALS.md): a product holds a code range, not one record per chair. `tracking` is
 * `{ prefix: 'CH', first: 1, count: 20 }`, so the unit codes are CH-0001 to CH-0020 and nothing else is stored. The QR text of a
 * unit is `SE-<companyId>-<productId>-<code>`: no price, no name, no personal data. Nothing here writes anything.
 */
export type Tracking = NonNullable<Product['tracking']>;

export const MAX_TRACKED_UNITS = 500;
const PREFIX = /^[A-Z0-9]{2,6}$/;

/**
 * A ready-to-use code prefix from a product's name, so the company is never required to invent one by hand (global
 * UX rule: generate defaults automatically). Multi-word names use each word's first letter ("Banquet Chair" → "BC",
 * "LED Video Wall Panel" → "LVWP"); a single word uses its first three letters. Never produces fewer than 2 or more
 * than 6 characters (the same bounds `trackingError` already enforces). An empty or symbol-only name suggests nothing.
 */
export function suggestTrackingPrefix(name: string): string {
  const words = name.trim().toUpperCase().replace(/[^A-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const raw = words.length > 1 ? words.map((w) => w[0]).join('') : words[0];
  const letters = raw.replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return letters.length >= 2 ? letters : '';
}

/** How many units to suggest tracking, from the product's own current stock: every unit, up to the platform limit. */
export function suggestTrackingCount(stockForSale: number, stockForRent: number): number | null {
  const total = Math.max(0, Math.floor(stockForSale) || 0) + Math.max(0, Math.floor(stockForRent) || 0);
  return total > 0 ? Math.min(total, MAX_TRACKED_UNITS) : null;
}

export function trackingError(tracking: Tracking | null, units: number): string {
  if (!tracking) return '';
  if (!PREFIX.test(tracking.prefix)) return 'The code prefix is 2 to 6 capital letters or digits, for example CH.';
  if (!Number.isInteger(tracking.first) || tracking.first < 1) return 'Codes start at 1 or more.';
  if (!Number.isInteger(tracking.count) || tracking.count < 1) return 'Track at least 1 unit.';
  if (tracking.count > MAX_TRACKED_UNITS) return `Track at most ${MAX_TRACKED_UNITS} units per product.`;
  if (tracking.count > units) return `You track ${tracking.count} units but own ${units}. Track no more than you own.`;
  return '';
}

export function unitCode(tracking: Tracking, index: number): string {
  return `${tracking.prefix}-${String(tracking.first + index).padStart(4, '0')}`;
}

export function unitCodes(tracking: Tracking | null | undefined): string[] {
  if (!tracking || trackingError(tracking, Number.MAX_SAFE_INTEGER)) return [];
  return Array.from({ length: tracking.count }, (_, i) => unitCode(tracking, i));
}

export function qrText(product: Pick<Product, 'id' | 'companyId'>, code: string): string {
  return `SE-${product.companyId}-${product.id}-${code}`;
}

export interface ScannedUnit {
  companyId: string;
  productId: string;
  code: string;
}

/** Reads a scanned or typed text back into its parts; anything that is not one of our codes is null. */
export function parseQrText(text: string): ScannedUnit | null {
  const match = /^SE-([^-\s]+)-([^-\s]+)-([A-Z0-9]{2,6}-\d{4,})$/.exec(text.trim());
  return match ? { companyId: match[1], productId: match[2], code: match[3] } : null;
}

/** True when the code is one of the codes the product currently has. */
export function isUnitOf(tracking: Tracking | null | undefined, code: string): boolean {
  return unitCodes(tracking).includes(code);
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);

/** A rental, as far as unit codes are concerned. `unitCodes` is the optional field proposed for Yaqeen's rentals; absent today. */
export interface RentalWithCodes {
  id: string;
  productId: string;
  status: string;
  unitCodes?: string[] | null;
}

export type LookupResult =
  | { kind: 'invalid' }
  | { kind: 'other-company' }
  | { kind: 'unknown-product' }
  | { kind: 'not-a-unit'; productName: string }
  | { kind: 'unit'; productId: string; productName: string; code: string; number: number; of: number; activeRentalId: string | null };

/** What a scanned or typed code means for this company: which unit of which product, and the active rental that holds it, if recorded. */
export function lookupUnit(
  text: string,
  companyId: string,
  products: readonly Pick<Product, 'id' | 'companyId' | 'name' | 'tracking'>[],
  rentals: readonly RentalWithCodes[],
): LookupResult {
  const scanned = parseQrText(text);
  if (!scanned) return { kind: 'invalid' };
  if (scanned.companyId !== companyId) return { kind: 'other-company' };
  const product = products.find((p) => p.id === scanned.productId && p.companyId === companyId);
  if (!product) return { kind: 'unknown-product' };
  const codes = unitCodes(product.tracking);
  const at = codes.indexOf(scanned.code);
  if (at < 0) return { kind: 'not-a-unit', productName: product.name };
  const active = rentals.find((r) => r.productId === product.id && ['approved', 'delivered', 'overdue'].includes(r.status) && (r.unitCodes ?? []).includes(scanned.code));
  return { kind: 'unit', productId: product.id, productName: product.name, code: scanned.code, number: at + 1, of: codes.length, activeRentalId: active?.id ?? null };
}

/** A printable page of labels (one QR code and its code per unit). Names are escaped; the page contains no script. */
export function labelsHtml(product: Pick<Product, 'id' | 'companyId' | 'name' | 'tracking'>, svgOf: (text: string) => string | null): string {
  const cells = unitCodes(product.tracking).map((code) => {
    const svg = svgOf(qrText(product, code));
    return `<figure>${svg ?? ''}<figcaption><strong>${escapeHtml(code)}</strong><br>${escapeHtml(product.name)}</figcaption></figure>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Labels: ${escapeHtml(product.name)}</title><style>`
    + 'body{font-family:Arial,sans-serif;margin:12mm}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm}'
    + 'figure{margin:0;border:1px dashed #888;padding:4mm;text-align:center;break-inside:avoid}figure svg{width:36mm;height:36mm}figcaption{font-size:11pt;margin-top:2mm}'
    + `</style></head><body><div class="grid">${cells}</div></body></html>`;
}

/**
 * INV-05: the codes to offer when units go out on a rental. The first `quantity` codes of the product that no other holding rental has
 * recorded for an overlapping period. "Holding" and "overlapping" are the availability rule's own (hold window with transit, overdue and the
 * product's buffer), so a code is never offered while the calendar says that unit is out. It only reads: recording the codes on the rental
 * at hand-over belongs to the rentals owner (PROPOSALS.md). Rentals without `unitCodes` hold units but no code, so they are counted in
 * `untracked`: the units that are out without a recorded code, which can reduce how many labelled units are really free.
 */
export interface UnitOffer {
  codes: string[];
  /** How many units were asked for but have no free code (not enough tracked units). */
  shortBy: number;
  /** Units out on overlapping rentals that did not record codes. */
  untracked: number;
}

export function freeUnitCodes(
  tracking: Tracking | null | undefined,
  rentals: readonly (RentalWithCodes & { quantity?: number; period?: { startDate: string; endDate: string }; delivery?: unknown; createdAt?: string | null })[],
  productId: string,
  start: string,
  end: string,
  quantity: number,
  today: string,
  bufferDays = 0,
): UnitOffer {
  const all = unitCodes(tracking);
  const taken = new Set<string>();
  let untracked = 0;
  for (const rental of rentals) {
    if (rental.productId !== productId || !rental.period) continue;
    const window = holdWindow({ id: rental.id, quantity: rental.quantity ?? 0, status: rental.status, period: rental.period, delivery: rental.delivery as never, createdAt: rental.createdAt }, today, bufferDays);
    if (!window || !(window.from < end && start < window.to)) continue;
    const recorded = (rental.unitCodes ?? []).filter((code) => all.includes(code));
    recorded.forEach((code) => taken.add(code));
    untracked += Math.max(0, (rental.quantity ?? 0) - recorded.length);
  }
  const free = all.filter((code) => !taken.has(code));
  const wanted = Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
  return { codes: free.slice(0, wanted), shortBy: Math.max(0, wanted - free.length), untracked };
}

// ---- AIF-23 location and condition of a unit ----

export const MAX_NOTE = 120;

/** Where a unit is now: with the customer while a rental holds it, otherwise its own recorded place or the product's storage place. */
export function unitPlace(tracking: Tracking | null | undefined, code: string, activeRentalId: string | null): string {
  if (activeRentalId) return `With the customer (rental ${activeRentalId})`;
  return tracking?.units?.[code]?.location?.trim() || tracking?.location?.trim() || 'Not recorded';
}

/** The tracking record with one unit's location and condition set (blank values remove the note). Pure: the caller saves it. */
export function withUnitNote(tracking: Tracking, code: string, note: { location: string; condition: string }, now = new Date().toISOString()): Tracking {
  if (!unitCodes(tracking).includes(code)) throw new Error('This code is outside the range you currently label.');
  const location = note.location.trim().slice(0, MAX_NOTE);
  const condition = note.condition.trim().slice(0, MAX_NOTE);
  const units = { ...(tracking.units ?? {}) };
  if (location || condition) units[code] = { ...(location ? { location } : {}), ...(condition ? { condition } : {}), updatedAt: now };
  else delete units[code];
  const { units: _old, ...rest } = tracking;
  return Object.keys(units).length ? { ...rest, units } : rest;
}
