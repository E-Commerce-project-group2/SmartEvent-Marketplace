import type { Product } from '../models/product.model';

/**
 * PROD-11: cargo details of a product, as plain functions the delivery module can call (no Angular, no MockAPI).
 *
 * What is stored, per ONE unit, on the product (all optional, so older records still load):
 *   specs.weight      { value, unit: 'kg' }
 *   specs.dimensions  { width, depth, height, unit: 'cm' }   (`depth` is the length, front to back)
 * Units are fixed: kilograms and centimetres.
 *
 * What is calculated, never stored, for a SHIPMENT: the quantity comes from the order or rental line (not from the stock of
 * the product), so the totals are worked out here: total weight, total volume, the heaviest piece and the longest side.
 * The volume is the sum of the unit boxes (width x length x height). It is an upper bound: it does not pack or stack anything.
 *
 * A product with no weight, or with a size of 0 on any side, is incomplete. Nothing is invented for it: totals are `null`
 * and `needsManualAssessment` is true, so the delivery side asks for a manual assessment.
 */

/** Upper limits that keep typing mistakes out of the catalog. */
export const MAX_WEIGHT_KG = 5_000;
export const MAX_SIDE_CM = 1_500;

export type CargoGap = 'weight' | 'length' | 'width' | 'height';

type CargoSource = Pick<Product, 'specs'>;

/** Measurements of one unit. A value is `null` when it is missing or not above 0. */
export interface UnitCargo {
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  /** One unit as a box, in cubic metres. `null` when any side is missing. */
  volumeM3: number | null;
  /** What is missing, in a fixed order. Empty means the cargo details are complete. */
  missing: CargoGap[];
  needsManualAssessment: boolean;
}

export interface ShipmentCargo {
  quantity: number;
  unit: UnitCargo;
  /** Every figure below is `null` while the product is incomplete. */
  totalWeightKg: number | null;
  totalVolumeM3: number | null;
  /** The heaviest single piece: the weight of one unit. */
  heaviestPieceKg: number | null;
  /** The longest side of any single piece, in cm (the biggest of width, length and height). */
  longestSideCm: number | null;
  needsManualAssessment: boolean;
}

export interface CargoLine {
  productId: string;
  quantity: number;
}

export interface CargoLineResult extends ShipmentCargo {
  productId: string;
  name: string;
}

export interface OrderCargo {
  lines: CargoLineResult[];
  /** Total number of pieces on the lines that could be worked out. */
  pieces: number;
  totalWeightKg: number | null;
  totalVolumeM3: number | null;
  heaviestPieceKg: number | null;
  longestSideCm: number | null;
  /** True when any line is incomplete, its product is unknown, or its quantity is invalid. Totals are `null` then. */
  needsManualAssessment: boolean;
  /** Why the totals are `null`, line by line. */
  problems: string[];
}

const positive = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);
const round = (value: number): number => Math.round(value * 1000) / 1000;
const round6 = (value: number): number => Math.round(value * 1_000_000) / 1_000_000;

/** Measurements of one unit, with `null` for anything missing. Safe for records saved before PROD-11. */
export function unitCargo(product: CargoSource): UnitCargo {
  const weightKg = positive(product.specs?.weight?.value);
  const lengthCm = positive(product.specs?.dimensions?.depth);
  const widthCm = positive(product.specs?.dimensions?.width);
  const heightCm = positive(product.specs?.dimensions?.height);
  const missing: CargoGap[] = [];
  if (weightKg === null) missing.push('weight');
  if (lengthCm === null) missing.push('length');
  if (widthCm === null) missing.push('width');
  if (heightCm === null) missing.push('height');
  const volumeM3 = lengthCm !== null && widthCm !== null && heightCm !== null ? round6((lengthCm * widthCm * heightCm) / 1_000_000) : null;
  return { weightKg, lengthCm, widthCm, heightCm, volumeM3, missing, needsManualAssessment: missing.length > 0 };
}

export function isCargoComplete(product: CargoSource): boolean {
  return !unitCargo(product).needsManualAssessment;
}

/** What the company still has to enter, in words (for the product page and the delivery module). */
export function cargoGapText(missing: readonly CargoGap[]): string {
  return missing.length ? `Missing: ${missing.join(', ')}` : '';
}

/** Cargo of `quantity` units of one product. The quantity must be a whole number above 0. */
export function cargoFor(product: CargoSource, quantity: number): ShipmentCargo {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError('The quantity must be a whole number above 0.');
  const unit = unitCargo(product);
  const complete = !unit.needsManualAssessment;
  return {
    quantity,
    unit,
    totalWeightKg: complete ? round(unit.weightKg! * quantity) : null,
    totalVolumeM3: complete ? round(unit.lengthCm! * unit.widthCm! * unit.heightCm! * quantity / 1_000_000) : null,
    heaviestPieceKg: complete ? unit.weightKg : null,
    longestSideCm: complete ? Math.max(unit.lengthCm!, unit.widthCm!, unit.heightCm!) : null,
    needsManualAssessment: !complete,
  };
}

/**
 * Cargo of a whole order or rental: its lines (`items[]` of an order, or the single product of a rental) and the
 * products they point to. Lines of the same product are kept apart. An unknown product or a bad quantity never
 * guesses: the totals become `null` and the problem is listed.
 */
export function cargoForLines(lines: readonly CargoLine[], products: readonly Pick<Product, 'id' | 'name' | 'specs'>[]): OrderCargo {
  const byId = new Map(products.map((product) => [product.id, product]));
  const results: CargoLineResult[] = [];
  const problems: string[] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) { problems.push(`Product ${line.productId} was not found.`); continue; }
    let cargo: ShipmentCargo;
    try {
      cargo = cargoFor(product, line.quantity);
    } catch {
      problems.push(`${product.name}: the quantity must be a whole number above 0.`);
      continue;
    }
    if (cargo.needsManualAssessment) problems.push(`${product.name}: ${cargoGapText(cargo.unit.missing)}.`);
    results.push({ ...cargo, productId: product.id, name: product.name });
  }
  const trusted = problems.length === 0 && results.length > 0;
  return {
    lines: results,
    pieces: results.reduce((total, line) => total + line.quantity, 0),
    totalWeightKg: trusted ? round(results.reduce((total, line) => total + line.totalWeightKg!, 0)) : null,
    totalVolumeM3: trusted ? round(results.reduce((total, line) => total + line.totalVolumeM3!, 0)) : null,
    heaviestPieceKg: trusted ? Math.max(...results.map((line) => line.heaviestPieceKg!)) : null,
    longestSideCm: trusted ? Math.max(...results.map((line) => line.longestSideCm!)) : null,
    needsManualAssessment: !trusted,
    problems: lines.length === 0 ? ['There are no lines to ship.'] : problems,
  };
}
