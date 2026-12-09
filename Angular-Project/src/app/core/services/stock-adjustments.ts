import type { StockAdjustment } from '../models/product.model';

/**
 * O19 Stock Adjustment History (Equipment DFD): every change of a stock number leaves a line with who, when, why, from and to, and
 * one adjustment is applied only once. The history is an optional append-only array on the product (`stockAdjustments`); it is the
 * same idea as `statusHistory` on orders and rentals. A line is never edited or removed, except that only the last
 * MAX_ADJUSTMENTS lines are kept so one record stays small. MockAPI replaces arrays whole on PUT, so the array is always rebuilt
 * from the freshly read product (StockService does this right before writing).
 */
export const MAX_ADJUSTMENTS = 50;
export const MIN_REASON = 3;
export const MAX_REASON = 200;

/** One id per click of "Save stock". A retry or a second click of the same dialog carries the same id and is ignored. */
export function newRequestId(userId: string, now = Date.now(), random = Math.random()): string {
  return `adj-${userId || 'x'}-${now}-${Math.floor(random * 1e6).toString(36)}`;
}

/** A message when the reason is not acceptable for a count made by the company, otherwise ''. */
export function reasonError(reason: string): string {
  const text = reason.trim();
  if (text.length < MIN_REASON) return `Say why the stock changes (at least ${MIN_REASON} characters).`;
  if (text.length > MAX_REASON) return `Keep the reason within ${MAX_REASON} characters.`;
  return '';
}

export interface AdjustmentContext {
  byUserId: string;
  reason: string;
  requestId: string;
  source: StockAdjustment['source'];
  at: string;
}

/** The lines for the pools whose number changed. Nothing changed, nothing recorded. */
export function adjustmentLines(before: { forSale: number; forRent: number }, after: { forSale: number; forRent: number }, ctx: AdjustmentContext): StockAdjustment[] {
  const lines: StockAdjustment[] = [];
  if (before.forSale !== after.forSale) lines.push({ at: ctx.at, byUserId: ctx.byUserId, pool: 'sale', from: before.forSale, to: after.forSale, reason: ctx.reason.trim(), requestId: ctx.requestId, source: ctx.source });
  if (before.forRent !== after.forRent) lines.push({ at: ctx.at, byUserId: ctx.byUserId, pool: 'rent', from: before.forRent, to: after.forRent, reason: ctx.reason.trim(), requestId: ctx.requestId, source: ctx.source });
  return lines;
}

/** True when a line with this request id is already in the history: the adjustment was applied. */
export function alreadyApplied(history: readonly StockAdjustment[] | undefined, requestId: string): boolean {
  return !!requestId && (history ?? []).some((line) => line.requestId === requestId);
}

/** The history with the new lines added at the end, keeping the last MAX_ADJUSTMENTS. Lines whose request id and pool are already there are skipped. */
export function appendAdjustments(history: readonly StockAdjustment[] | undefined, lines: readonly StockAdjustment[]): StockAdjustment[] {
  const out = [...(history ?? [])];
  for (const line of lines) if (!out.some((old) => old.requestId === line.requestId && old.pool === line.pool)) out.push(line);
  return out.slice(-MAX_ADJUSTMENTS);
}

/** The automatic reason of a stock move that comes from an order or a rental (the caller gave none). */
export function automaticReason(mode: 'sale' | 'rent', delta: number): string {
  if (mode === 'sale') return delta < 0 ? 'Units taken by a confirmed order' : 'Units given back (order cancelled or returned)';
  return delta < 0 ? 'Units taken by a rental' : 'Units given back (rental returned or cancelled)';
}

/** One readable line for the history list. */
export function describeAdjustment(line: StockAdjustment): string {
  const pool = line.pool === 'sale' ? 'For sale' : 'For rent';
  return `${pool}: ${line.from} → ${line.to}. ${line.reason}`;
}
