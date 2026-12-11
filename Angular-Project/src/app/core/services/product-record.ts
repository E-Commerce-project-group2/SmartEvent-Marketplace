import type { Product, ProductCondition, ProductOfferType, ProductStatus } from '../models/product.model';
import { MAX_SIDE_CM, MAX_WEIGHT_KG } from './cargo';
import { cleanPeriods, periodsErrors, readPeriods } from './availability-periods';
import { adjustmentLines, appendAdjustments } from './stock-adjustments';
import { trackingError, unitCodes } from './unit-codes';
import { imageLinksError } from './image-links';

/** What the Manage Products form edits. Plain values only, so the form stays simple. */
export interface ProductDraft {
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  categoryId: string;
  offerType: ProductOfferType;
  status: 'published' | 'draft';
  condition: ProductCondition;
  conditionNote: string;
  salePrice: number | null;
  dailyPrice: number | null;
  weeklyPrice: number | null;
  minDays: number;
  maxDays: number;
  deposit: number;
  deliveryFee: number;
  /** Rental terms the platform already reads (decision 7, approved by Tariq): the late fee per day and the early-return refund policy. */
  lateFeePerDay: number;
  earlyReturnPolicy: 'no_refund' | 'prorated';
  rentalTerms: string;
  stockForSale: number;
  stockForRent: number;
  images: { url: string; alt: string }[];
  brand: string;
  material: string;
  color: string;
  width: number;
  depth: number;
  height: number;
  /** PROD-11: weight of one unit in kg. `null` means not entered. */
  weightKg: number | null;
  city: string;
  tags: string;
  /** PROD-01: rental window (empty = no limit) and days kept back. Only used when the product is for rent. */
  availFrom: string;
  availTo: string;
  blocked: { from: string; to: string; reason: string }[];
  /** Decision 28: preparation days before each outbound trip and after each return. */
  bufferDays: number | null;
  /** INV-05: code prefix (empty = no unit codes) and how many units get a code. */
  trackingPrefix: string;
  trackingCount: number | null;
}

/**
 * A company's single operating mode, read from `companies.equipmentActivity` (Tareq's field, consumed here, never
 * written). `undefined` means the company's mode is not yet a single fixed choice (missing on an older row, or still
 * the legacy `'both'`): until the team's `companies` contract drops `'both'`, those companies keep today's behaviour
 * and are not forced into one mode here. See docs/OFFER-TYPE-MIGRATION.md.
 */
export type CompanyOfferMode = 'sale' | 'rent';

export const MAX_IMAGES = 8;
/** Statuses an edit keeps as they are: the form cannot publish a suspended, archived or pending product. */
export const KEPT_STATUSES: readonly ProductStatus[] = ['suspended', 'archived', 'pending'];
/** Upper limits that keep typing mistakes (an extra zero) out of the catalog. */
export const MAX_PRICE = 100_000;
export const MAX_STOCK = 10_000;
export const MAX_RENTAL_DAYS = 365;

export function emptyDraft(): ProductDraft {
  return {
    name: '', nameAr: '', description: '', descriptionAr: '', categoryId: '', offerType: 'sale', status: 'published',
    condition: 'new', conditionNote: '', salePrice: null, dailyPrice: null, weeklyPrice: null, minDays: 1, maxDays: 30,
    deposit: 0, deliveryFee: 0, lateFeePerDay: 0, earlyReturnPolicy: 'no_refund', rentalTerms: '', stockForSale: 0, stockForRent: 0, images: [], brand: '', material: '',
    color: '', width: 0, depth: 0, height: 0, weightKg: null, city: '', tags: '',
    availFrom: '', availTo: '', blocked: [], bufferDays: null, trackingPrefix: '', trackingCount: null,
  };
}

export function toDraft(p: Product): ProductDraft {
  return {
    name: p.name, nameAr: p.nameAr, description: p.description, descriptionAr: p.descriptionAr, categoryId: p.categoryId,
    offerType: p.offerType, status: p.status === 'draft' ? 'draft' : 'published', condition: p.condition, conditionNote: p.conditionNote,
    salePrice: p.sale?.price ?? null, dailyPrice: p.rental?.dailyPrice ?? null, weeklyPrice: p.rental?.weeklyPrice ?? null,
    minDays: p.rental?.minDays ?? 1, maxDays: p.rental?.maxDays ?? 30, deposit: p.rental?.deposit ?? 0, deliveryFee: p.rental?.deliveryFee ?? 0,
    lateFeePerDay: p.rental?.lateFeePerDay ?? 0, earlyReturnPolicy: p.rental?.earlyReturnPolicy === 'prorated' ? 'prorated' : 'no_refund',
    rentalTerms: (p.rental?.terms ?? []).join('\n'), stockForSale: p.stock.forSale, stockForRent: p.stock.forRent,
    images: p.images.map((image) => ({ ...image })),
    brand: p.specs.brand === 'Unspecified' ? '' : p.specs.brand, material: p.specs.material, color: p.specs.color === 'Unspecified' ? '' : p.specs.color,
    width: p.specs.dimensions.width, depth: p.specs.dimensions.depth, height: p.specs.dimensions.height, weightKg: p.specs.weight?.value ?? null,
    city: p.location.city, tags: p.tags.join(', '),
    availFrom: readPeriods(p.availability)?.from ?? '', availTo: readPeriods(p.availability)?.to ?? '',
    blocked: (readPeriods(p.availability)?.blocked ?? []).map((b) => ({ ...b })),
    bufferDays: readPeriods(p.availability)?.bufferDays ?? null,
    trackingPrefix: p.tracking?.prefix ?? '', trackingCount: p.tracking?.count ?? null,
  };
}

const isCount = (value: number): boolean => Number.isInteger(value) && value >= 0;
/** A JOD price: above 0, up to the limit, at most 3 decimals (fils). */
const isPrice = (value: number | null): boolean => value != null && Number.isFinite(value) && value > 0 && value <= MAX_PRICE && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;
const isMoneyAmount = (value: number): boolean => Number.isFinite(value) && value >= 0 && value <= MAX_PRICE && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;

/** A number from an input; an empty number input gives null, which means not entered. */
const side = (value: number | null): number => (typeof value === 'number' ? value : 0);
/** A weight in kg: above 0, up to the limit, at most 3 decimals (grams). */
const isWeight = (value: number): boolean => Number.isFinite(value) && value > 0 && value <= MAX_WEIGHT_KG && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;

/**
 * Returns one message per invalid field. An empty object means the draft can be saved.
 * `companyMode`, when the company already operates in one fixed mode (sale only or rental only, read from
 * `companies.equipmentActivity`), requires the product's offer type to match it. A company without a fixed mode yet
 * is not restricted here (see `CompanyOfferMode`), but `'both'` is refused for every product either way: it is no
 * longer a supported offer type, whatever the company's own mode is.
 */
export function validateDraft(d: ProductDraft, companyMode?: CompanyOfferMode, activeCategoryIds?: readonly string[]): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.offerType === 'both') {
    errors['offerType'] = 'An equipment company sells or rents, not both. Choose one.';
  } else if (companyMode && d.offerType !== companyMode) {
    errors['offerType'] = companyMode === 'sale'
      ? 'This company sells equipment. Products here are for sale, not for rent.'
      : 'This company rents equipment. Products here are for rent, not for sale.';
  }
  const sells = d.offerType !== 'rent';
  const rents = d.offerType !== 'sale';
  if (d.name.trim().length < 3 || d.name.trim().length > 80) errors['name'] = 'Enter a name of 3 to 80 characters.';
  if (d.description.trim().length < 10 || d.description.trim().length > 2000) errors['description'] = 'Describe the product in 10 to 2000 characters.';
  if (d.nameAr.trim().length > 80) errors['nameAr'] = 'The Arabic name can have at most 80 characters.';
  if (!d.categoryId) errors['categoryId'] = 'Choose a category.';
  else if (activeCategoryIds && !activeCategoryIds.includes(d.categoryId)) errors['categoryId'] = 'This category is no longer available. Choose an active equipment category.';
  if (sells && !isPrice(d.salePrice)) errors['salePrice'] = `Enter a sale price above 0 and up to ${MAX_PRICE}, with at most 3 decimals.`;
  if (rents && !isPrice(d.dailyPrice)) errors['dailyPrice'] = `Enter a daily rental price above 0 and up to ${MAX_PRICE}, with at most 3 decimals.`;
  if (rents && d.weeklyPrice != null) {
    if (!isPrice(d.weeklyPrice)) errors['weeklyPrice'] = 'The weekly price must be above 0 (at most 3 decimals), or leave it empty.';
    else if (isPrice(d.dailyPrice) && d.weeklyPrice >= (d.dailyPrice as number) * 7) errors['weeklyPrice'] = 'The weekly price must be lower than 7 days at the daily price, or the weekly rate gives no discount.';
  }
  if (rents && (!isCount(d.minDays) || d.minDays < 1)) errors['minDays'] = 'The minimum rental is at least 1 day.';
  if (rents && (!isCount(d.maxDays) || d.maxDays < d.minDays || d.maxDays > MAX_RENTAL_DAYS)) errors['maxDays'] = `The maximum must be a whole number from the minimum up to ${MAX_RENTAL_DAYS} days.`;
  if (rents && !isMoneyAmount(d.deposit)) errors['deposit'] = 'Enter a deposit from 0 to 100000 JOD, with at most 3 decimals.';
  if (rents && !isMoneyAmount(d.deliveryFee)) errors['deliveryFee'] = 'Enter a delivery fee from 0 to 100000 JOD, with at most 3 decimals.';
  if (rents && !(d.lateFeePerDay >= 0 && d.lateFeePerDay <= MAX_PRICE && Math.abs(d.lateFeePerDay * 1000 - Math.round(d.lateFeePerDay * 1000)) < 1e-6)) errors['lateFeePerDay'] = 'The late fee per day must be 0 or more, with at most 3 decimals.';
  if (rents && d.earlyReturnPolicy !== 'no_refund' && d.earlyReturnPolicy !== 'prorated') errors['earlyReturnPolicy'] = 'Choose an early-return policy.';
  if (sells && !(isCount(d.stockForSale) && d.stockForSale <= MAX_STOCK)) errors['stockForSale'] = `Enter a whole number from 0 to ${MAX_STOCK}.`;
  if (rents && !(isCount(d.stockForRent) && d.stockForRent <= MAX_STOCK)) errors['stockForRent'] = `Enter a whole number from 0 to ${MAX_STOCK}.`;
  const imageProblem = imageLinksError(d.images, MAX_IMAGES, true); // a product also takes photos from the computer
  if (imageProblem) errors['images'] = imageProblem;
  const sides = [d.width, d.depth, d.height].map(side);
  if (sides.some((n) => n < 0 || n > MAX_SIDE_CM || !Number.isFinite(n))) errors['size'] = `Each size must be between 0 and ${MAX_SIDE_CM} cm.`;
  else if (sides.some((n) => n > 0) && sides.some((n) => n <= 0)) errors['size'] = 'Enter all three sizes (width, length, height), or leave all of them empty.';
  if (d.weightKg != null && !isWeight(d.weightKg)) errors['weight'] = `The weight must be above 0 and up to ${MAX_WEIGHT_KG} kg, with at most 3 decimals, or leave it empty.`;
  if (rents) {
    const problems = periodsErrors(periodsOf(d));
    if (problems.length) errors['availability'] = problems[0];
  }
  const tracked = trackingOf(d);
  if (d.trackingPrefix.trim() || d.trackingCount != null) {
    const total = (sells ? d.stockForSale : 0) + (rents ? d.stockForRent : 0);
    const problem = tracked ? trackingError(tracked, total) : 'Enter how many units get a code.';
    if (problem) errors['tracking'] = problem;
  }
  return errors;
}

/** The availability periods the form describes; null when nothing is entered. */
export function periodsOf(d: ProductDraft) {
  const from = d.availFrom.trim() || null;
  const to = d.availTo.trim() || null;
  const bufferDays = d.bufferDays === null || d.bufferDays === undefined || (d.bufferDays as unknown) === '' ? 0 : Number(d.bufferDays);
  return from || to || d.blocked.length || bufferDays ? { from, to, blocked: d.blocked.map((b) => ({ ...b })), ...(bufferDays ? { bufferDays } : {}) } : null;
}

/** The unit-code range the form describes; null when no prefix or no count is entered. */
export function trackingOf(d: ProductDraft): { prefix: string; first: number; count: number } | null {
  const prefix = d.trackingPrefix.trim().toUpperCase();
  return prefix && d.trackingCount != null ? { prefix, first: 1, count: Number(d.trackingCount) } : null;
}

const slugify = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * Builds the full record to save. The live records carry price, stock and rating twice (nested contract fields and
 * flat fields), so both are written here and always agree. When editing, fields the form does not touch are kept.
 */
export function buildRecord(d: ProductDraft, companyId: string, old?: Product, by?: { userId: string; now?: string }): Record<string, unknown> {
  const sells = d.offerType !== 'rent';
  const rents = d.offerType !== 'sale';
  const forSale = sells ? d.stockForSale : 0;
  const forRent = rents ? d.stockForRent : 0;
  const quantity = forSale + forRent;
  // units already sold or rented stay out of the available count when the owner changes the totals
  const taken = old ? Math.max(0, old.quantity - old.availableQuantity) : 0;
  const availableQuantity = Math.max(0, quantity - taken);
  const dims = { width: side(d.width), depth: side(d.depth), height: side(d.height), unit: 'cm' as const };
  const weight = d.weightKg != null && d.weightKg > 0 ? { value: d.weightKg, unit: 'kg' as const } : null;
  const details = [d.material.trim(), dims.width > 0 && dims.depth > 0 && dims.height > 0 ? `${dims.width} × ${dims.depth} × ${dims.height} cm` : '', weight ? `${weight.value} kg` : '']
    .filter(Boolean).join('; ');
  const terms = d.rentalTerms.split('\n').map((line) => line.trim()).filter(Boolean);
  const sale = sells ? { price: d.salePrice as number, currency: 'JOD' as const } : null;
  const rental = rents
    ? {
        dailyPrice: d.dailyPrice as number, weeklyPrice: d.weeklyPrice, minDays: d.minDays, maxDays: d.maxDays, deposit: d.deposit,
        deliveryFee: d.deliveryFee, lateFeePerDay: Number(d.lateFeePerDay) || 0, earlyReturnPolicy: d.earlyReturnPolicy === 'prorated' ? 'prorated' : 'no_refund', terms,
      }
    : null;
  // O19: a stock number that changes through the form (a new product, or a pool that was just opened) is recorded like any other change
  const lines = adjustmentLines(old?.stock ?? { forSale: 0, forRent: 0 }, { forSale, forRent }, {
    byUserId: by?.userId ?? 'system', reason: old ? 'Stock set in the product form' : 'Opening stock', requestId: `form-${by?.now ?? 'save'}-${old?.id ?? 'new'}`, source: 'form', at: by?.now ?? new Date().toISOString(),
  });
  const history = appendAdjustments(old?.stockAdjustments, lines);
  const tracking = trackingOf(d);
  // the form only chooses between draft and published; suspended (admin), archived and pending are never changed by an edit
  const status: ProductStatus = old && KEPT_STATUSES.includes(old.status) ? old.status : d.status;
  return {
    companyId: old?.companyId ?? companyId,
    categoryId: d.categoryId,
    name: d.name.trim(), nameAr: d.nameAr.trim(), slug: slugify(d.name), description: d.description.trim(), descriptionAr: d.descriptionAr.trim(),
    images: d.images.map((image) => ({ url: image.url.trim(), alt: image.alt.trim() || d.name.trim() })),
    avatar: [],
    offerType: d.offerType, sale, rental,
    salePrice: sale ? sale.price : null, dailyRentalPrice: rental ? rental.dailyPrice : null, weeklyRentalPrice: rental ? rental.weeklyPrice : null,
    currency: 'JOD', rentalTerms: rental ? terms.join(' ') : null,
    stock: { forSale, forRent }, quantity, availableQuantity, isAvailable: availableQuantity > 0, isActive: status !== 'archived',
    condition: d.condition, conditionNote: d.conditionNote.trim(),
    specs: { brand: d.brand.trim() || 'Unspecified', material: d.material.trim(), color: d.color.trim() || 'Unspecified', dimensions: dims, ...(weight ? { weight } : {}) },
    specifications: { details },
    tags: d.tags.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    location: { city: d.city.trim() },
    rating: old?.rating ?? { avg: 0, count: 0 }, reviewCount: old?.reviewCount ?? 0,
    status,
    ...(old?.archivedAt ? { archivedAt: old.archivedAt } : {}),
    availability: rents ? cleanPeriods(periodsOf(d)) : null,
    // AIF-23: the storage place and the per-unit notes are kept when the product form is saved; notes of codes that no longer exist are dropped
    tracking: tracking && (sells || rents) ? keepUnitNotes(tracking, old?.tracking) : null,
    ...(history.length ? { stockAdjustments: history } : {}),
  };
}

/**
 * Global UX rule: a newly created record is the easiest one to find. Sorts newest `createdAt` first; a record with
 * no `createdAt` (none should exist going forward, but older seed data might) sorts after every dated one, and ties
 * break by the higher id, so the order is always well defined.
 */
export function newestFirst<T extends { id: string; createdAt?: string | null }>(a: T, b: T): number {
  const at = a.createdAt ? Date.parse(a.createdAt) : NaN;
  const bt = b.createdAt ? Date.parse(b.createdAt) : NaN;
  if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return bt - at;
  if (Number.isFinite(at) !== Number.isFinite(bt)) return Number.isFinite(bt) ? 1 : -1;
  return Number(b.id) - Number(a.id) || b.id.localeCompare(a.id);
}

/** AIF-23: an edit of the code range keeps the location and the notes of the units whose codes still exist. */
export function keepUnitNotes(next: { prefix: string; first: number; count: number }, old: Product['tracking'] | undefined): NonNullable<Product['tracking']> {
  if (!old) return next;
  const codes = new Set(unitCodes(next));
  const units = Object.fromEntries(Object.entries(old.units ?? {}).filter(([code]) => codes.has(code)));
  return { ...next, ...(old.location ? { location: old.location } : {}), ...(Object.keys(units).length ? { units } : {}) };
}
