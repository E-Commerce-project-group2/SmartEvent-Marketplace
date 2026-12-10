import type { CartLine } from '../models/cart.model';

/**
 * Guest shopping flow: how a guest cart (browser only) joins a customer's cart (MockAPI) after sign in.
 * Pure functions, so the rules are tested without a browser.
 *
 * Rules:
 *  - Two lines match when they are the same product, the same offer (buy or rent), the same rental dates and the same event.
 *    Their quantities are added. A rental of the same product on different dates is a separate line.
 *  - The customer's existing line keeps its id, price and date added; only the quantity grows.
 *  - Nothing is dropped or reduced here. Whether the combined quantity is available is decided by the cart page and the
 *    checkout (CartCatalogService / CartCheckoutService.quote), which show the problem and block checkout until it is fixed.
 */

/** Same product, same offer, same dates, same event. */
export function lineKey(line: CartLine): string {
  return JSON.stringify([line.productId, line.mode, line.rental?.startDate ?? null, line.rental?.endDate ?? null, line.eventId ?? null]);
}

export interface MergedLine {
  lineId: string;
  productId: string;
  mode: CartLine['mode'];
  /** Quantity the customer already had (0 when the line is new to the customer's cart). */
  before: number;
  /** Quantity brought by the guest cart. */
  added: number;
  /** Quantity after the merge. */
  after: number;
}

export interface MergeResult {
  items: CartLine[];
  /** One entry per guest line, in guest cart order. */
  lines: MergedLine[];
  /** Number of guest lines that were added to an existing line of the customer. */
  combined: number;
}

export function mergeCartLines(existing: CartLine[], guest: CartLine[]): MergeResult {
  const items = existing.map((line) => ({ ...line }));
  const byKey = new Map<string, CartLine>();
  for (const line of items) if (!byKey.has(lineKey(line))) byKey.set(lineKey(line), line);
  const lines: MergedLine[] = [];
  let combined = 0;
  for (const incoming of guest) {
    const key = lineKey(incoming);
    const match = byKey.get(key);
    if (match) {
      const before = match.quantity;
      match.quantity = before + incoming.quantity;
      combined++;
      lines.push({ lineId: match.lineId, productId: match.productId, mode: match.mode, before, added: incoming.quantity, after: match.quantity });
    } else {
      const line = { ...incoming };
      items.push(line);
      byKey.set(key, line);
      lines.push({ lineId: line.lineId, productId: line.productId, mode: line.mode, before: 0, added: incoming.quantity, after: line.quantity });
    }
  }
  return { items, lines, combined };
}

/** A stored guest line that has the shape the cart needs. Anything else (a damaged storage entry) is ignored when reading. */
export function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Record<string, unknown>;
  const rental = line['rental'] as Record<string, unknown> | null | undefined;
  return typeof line['lineId'] === 'string' && typeof line['productId'] === 'string' &&
    (line['mode'] === 'buy' || line['mode'] === 'rent') &&
    typeof line['quantity'] === 'number' && typeof line['unitPriceAtAdd'] === 'number' &&
    (rental === null || rental === undefined || (typeof rental['startDate'] === 'string' && typeof rental['endDate'] === 'string'));
}
