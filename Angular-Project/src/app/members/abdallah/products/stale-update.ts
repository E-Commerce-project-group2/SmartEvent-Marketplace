import type { Product } from '../../../core/models/product.model';
import { toDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';

/**
 * O13 Edit Product: "stale version or invalid update: reload the current record, do not overwrite silently".
 * MockAPI cannot reject an update that is based on an old copy, so before saving, Manage Products reads the product again and
 * compares it with the copy the seller opened. If anything the form can overwrite has changed (the stock after an order was
 * confirmed, a suspension, an edit in another tab), saving is refused until the seller loads the latest version.
 * The comparison uses the form's own fields, so changes the form never touches (ratings, reviews) do not block a save. This
 * narrows the window but cannot remove it: two saves in the same instant can still collide (a documented MockAPI limit).
 */
export type Staleness =
  | { kind: 'fresh' }
  | { kind: 'deleted' }
  | { kind: 'changed'; fields: string[] };

const LABELS: Record<keyof ProductDraft, string> = {
  name: 'name', nameAr: 'Arabic name', description: 'description', descriptionAr: 'Arabic description', categoryId: 'category',
  offerType: 'offer type', status: 'visibility', condition: 'condition', conditionNote: 'condition note', salePrice: 'sale price',
  dailyPrice: 'daily price', weeklyPrice: 'weekly price', minDays: 'minimum days', maxDays: 'maximum days', deposit: 'deposit',
  deliveryFee: 'delivery fee', lateFeePerDay: 'late fee', earlyReturnPolicy: 'early-return policy', rentalTerms: 'rental terms', stockForSale: 'sale stock', stockForRent: 'rental stock', images: 'photos',
  brand: 'brand', material: 'material', color: 'color', width: 'width', depth: 'length', height: 'height', weightKg: 'weight', city: 'city', tags: 'tags',
  availFrom: 'first rental day', availTo: 'last rental day', blocked: 'blocked days', bufferDays: 'preparation days', trackingPrefix: 'unit code prefix', trackingCount: 'tracked units',
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** What changed in the saved product since the seller opened it. Only form fields (and the status, which an edit never changes) count. */
export function checkStale(opened: Product, latest: Product | null): Staleness {
  if (!latest) return { kind: 'deleted' };
  const before = toDraft(opened);
  const now = toDraft(latest);
  const fields = (Object.keys(LABELS) as (keyof ProductDraft)[]).filter((key) => !same(before[key], now[key])).map((key) => LABELS[key]);
  if (opened.status !== latest.status && !fields.includes('visibility')) fields.push('status');
  return fields.length ? { kind: 'changed', fields } : { kind: 'fresh' };
}

export function staleMessage(result: Staleness): string {
  if (result.kind === 'deleted') return 'This product no longer exists, so it cannot be saved. Close this window and reload the list.';
  if (result.kind === 'fresh') return '';
  return `This product was changed after you opened it (${result.fields.join(', ')}). Saving now would overwrite those changes. Load the latest version to continue; your unsaved edits will be replaced.`;
}
