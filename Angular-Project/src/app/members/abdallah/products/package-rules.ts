import type { CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';
import { cargoForLines } from '../../../core/services/cargo';
import type { OrderCargo } from '../../../core/services/cargo';
import { MAX_STOCK } from '../../../core/services/product-record';
import { buyLineId, checkBuy, checkRent, rentLineId } from './product-rules';
import type { RentalReservation } from './product-rules';

/**
 * PROD-12 (engine): equipment packages as plain functions. A package is a list of products with a quantity each, for ONE company.
 *
 * Nothing here knows where a package is stored (that is a proposal, see members/abdallah/PROPOSALS.md). Every figure comes from the
 * same rules a single product uses, so a package can never show a price or an availability the checkout would not give:
 *   - price: the sum of the components. Sale = sale price x quantity. Rental = rentalCost() per component, which is what the cart
 *     checkout charges (one rental per product, each with its own delivery fee and deposit).
 *   - availability: the number of whole packages every component can still supply. Sale stock, rental stock, the rentals on the
 *     dates and the cart lines already held all count, exactly as checkBuy and checkRent count them.
 *   - cargo: cargoForLines over the components (needs weight and size on every component, otherwise manual assessment).
 * There is no package discount: the cart and checkout (Yaqeen, Nada) price each component on its own, so a discount shown here
 * would not be charged. A discount needs their approval first.
 */

export const MIN_PACKAGE_ITEMS = 2;
export const MAX_PACKAGE_ITEMS = 20;

export interface PackageItem {
  productId: string;
  quantity: number;
}

const money = (value: number): number => Math.round(value * 1000) / 1000;
const isPublic = (product: Product): boolean => product.status === 'published' && product.isActive !== false;

/** Why this list of items is not a valid package. An empty list means it is valid. */
export function packageProblems(items: readonly PackageItem[], products: readonly Product[], companyId: string): string[] {
  const problems: string[] = [];
  if (items.length < MIN_PACKAGE_ITEMS) problems.push(`A package needs at least ${MIN_PACKAGE_ITEMS} different products.`);
  if (items.length > MAX_PACKAGE_ITEMS) problems.push(`A package can have at most ${MAX_PACKAGE_ITEMS} products.`);
  const seen = new Set<string>();
  for (const item of items) {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (seen.has(item.productId)) { problems.push(`${product?.name ?? `Product ${item.productId}`} is listed twice. Raise its quantity instead.`); continue; }
    seen.add(item.productId);
    if (!product) { problems.push(`Product ${item.productId} was not found.`); continue; }
    if (product.companyId !== companyId) problems.push(`${product.name} belongs to another company.`);
    else if (!isPublic(product)) problems.push(`${product.name} is not published.`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_STOCK) problems.push(`${product?.name ?? item.productId}: the quantity must be a whole number from 1 to ${MAX_STOCK}.`);
  }
  return problems;
}

export interface PackageBuyLine {
  productId: string;
  name: string;
  /** Units of this product in the whole request (package quantity x count). */
  units: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PackageBuyCheck {
  error: string;
  /** Whole packages every component can still supply from sale stock, after the cart. */
  available: number;
  /** Price of `count` packages. Null until the request is valid. */
  price: number | null;
  lines: PackageBuyLine[];
}

/** Sale of `count` packages: every component must be for sale and fit in sale stock together with the cart. */
export function checkPackageBuy(items: readonly PackageItem[], products: readonly Product[], companyId: string, count: number, cartLines: readonly CartLine[]): PackageBuyCheck {
  const problems = packageProblems(items, products, companyId);
  if (problems.length) return { error: problems[0], available: 0, price: null, lines: [] };
  const members = items.map((item) => ({ item, product: products.find((p) => p.id === item.productId)! }));
  const units = Number.isInteger(count) && count >= 1 ? count : 1;

  let error = Number.isInteger(count) && count >= 1 ? '' : 'Enter a whole number of 1 or more.';
  let available = Number.POSITIVE_INFINITY;
  const lines: PackageBuyLine[] = [];
  for (const { item, product } of members) {
    const check = checkBuy(product, item.quantity * units, cartLines);
    available = Math.min(available, Math.floor(check.remaining / item.quantity));
    if (!error && check.error) error = `${product.name}: ${check.error}`;
    lines.push({ productId: product.id, name: product.name, units: item.quantity * units, unitPrice: product.sale?.price ?? 0, lineTotal: money((product.sale?.price ?? 0) * item.quantity * units) });
  }
  return { error, available: Number.isFinite(available) ? available : 0, price: error ? null : money(lines.reduce((total, line) => total + line.lineTotal, 0)), lines };
}

export interface PackageRentRequest {
  startDate: string;
  endDate: string;
  /** How many packages. */
  count: number;
}

export interface PackageRentLine {
  productId: string;
  name: string;
  units: number;
  subtotal: number;
  deliveryFee: number;
  deposit: number;
  total: number;
}

export interface PackageRentCost {
  subtotal: number;
  deliveryFee: number;
  deposit: number;
  /** What the checkout charges for all the components together. */
  total: number;
}

export interface PackageRentCheck {
  error: string;
  days: number;
  /** Whole packages every component has free for the whole period, after rentals and cart lines. */
  available: number;
  cost: PackageRentCost | null;
  lines: PackageRentLine[];
}

/**
 * Rental of `count` packages for the dates: every component goes through checkRent (its own terms, dates, availability and cart lines),
 * and the cost is the sum of what the checkout charges per component. `reservations` holds the rentals of each component by product id.
 */
export function checkPackageRent(
  items: readonly PackageItem[], products: readonly Product[], companyId: string, request: PackageRentRequest,
  reservations: Readonly<Record<string, readonly RentalReservation[]>>, cartLines: readonly CartLine[],
): PackageRentCheck {
  const problems = packageProblems(items, products, companyId);
  if (problems.length) return { error: problems[0], days: 0, available: 0, cost: null, lines: [] };
  const count = Number.isInteger(request.count) && request.count >= 1 ? request.count : 1;

  let error = Number.isInteger(request.count) && request.count >= 1 ? '' : 'Enter a whole number of 1 or more.';
  let available = Number.POSITIVE_INFINITY;
  let days = 0;
  const lines: PackageRentLine[] = [];
  for (const item of items) {
    const product = products.find((p) => p.id === item.productId)!;
    const check = checkRent(product, { startDate: request.startDate, endDate: request.endDate, quantity: item.quantity * count }, reservations[product.id] ?? [], cartLines);
    days = days || check.days;
    available = Math.min(available, Math.floor(check.available / item.quantity));
    if (!error && check.error) error = `${product.name}: ${check.error}`;
    if (check.cost) lines.push({ productId: product.id, name: product.name, units: item.quantity * count, subtotal: check.cost.subtotal, deliveryFee: check.cost.deliveryFee, deposit: check.cost.deposit, total: check.cost.total });
  }
  const sum = (pick: (line: PackageRentLine) => number): number => money(lines.reduce((total, line) => total + pick(line), 0));
  const cost = error ? null : { subtotal: sum((l) => l.subtotal), deliveryFee: sum((l) => l.deliveryFee), deposit: sum((l) => l.deposit), total: sum((l) => l.total) };
  return { error, days, available: Number.isFinite(available) ? available : 0, cost, lines: error ? [] : lines };
}

/** Cargo of `count` packages: the components' weight and size, multiplied. Incomplete components mean manual assessment. */
export function packageCargo(items: readonly PackageItem[], products: readonly Pick<Product, 'id' | 'name' | 'specs'>[], count: number): OrderCargo {
  return cargoForLines(items.map((item) => ({ productId: item.productId, quantity: item.quantity * count })), products);
}

/**
 * The cart lines that add `count` packages: one line per component, built the same way Product Details builds a single product's
 * line, so the cart, its availability checks and the checkout need no change. Call checkPackageBuy / checkPackageRent first.
 */
export function packageCartLines(items: readonly PackageItem[], products: readonly Product[], count: number, mode: 'buy' | 'rent', dates?: { startDate: string; endDate: string }, now = new Date().toISOString()): CartLine[] {
  return items.map((item) => {
    const product = products.find((p) => p.id === item.productId)!;
    const rent = mode === 'rent';
    return {
      lineId: rent ? rentLineId(product.id, dates!.startDate, dates!.endDate) : buyLineId(product.id),
      productId: product.id,
      mode,
      quantity: item.quantity * count,
      rental: rent ? { startDate: dates!.startDate, endDate: dates!.endDate } : null,
      unitPriceAtAdd: (rent ? product.rental?.dailyPrice : product.sale?.price) ?? 0,
      eventId: null,
      addedAt: now,
    };
  });
}
