import type { Product, ProductCondition, ProductOfferType, ProductStatus } from '../models/product.model';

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
  city: string;
  tags: string;
}

export const MAX_IMAGES = 8;

export function emptyDraft(): ProductDraft {
  return {
    name: '', nameAr: '', description: '', descriptionAr: '', categoryId: '', offerType: 'sale', status: 'published',
    condition: 'new', conditionNote: '', salePrice: null, dailyPrice: null, weeklyPrice: null, minDays: 1, maxDays: 30,
    deposit: 0, deliveryFee: 0, rentalTerms: '', stockForSale: 0, stockForRent: 0, images: [], brand: '', material: '',
    color: '', width: 0, depth: 0, height: 0, city: '', tags: '',
  };
}

export function toDraft(p: Product): ProductDraft {
  return {
    name: p.name, nameAr: p.nameAr, description: p.description, descriptionAr: p.descriptionAr, categoryId: p.categoryId,
    offerType: p.offerType, status: p.status === 'draft' ? 'draft' : 'published', condition: p.condition, conditionNote: p.conditionNote,
    salePrice: p.sale?.price ?? null, dailyPrice: p.rental?.dailyPrice ?? null, weeklyPrice: p.rental?.weeklyPrice ?? null,
    minDays: p.rental?.minDays ?? 1, maxDays: p.rental?.maxDays ?? 30, deposit: p.rental?.deposit ?? 0, deliveryFee: p.rental?.deliveryFee ?? 0,
    rentalTerms: (p.rental?.terms ?? []).join('\n'), stockForSale: p.stock.forSale, stockForRent: p.stock.forRent,
    images: p.images.map((image) => ({ ...image })),
    brand: p.specs.brand === 'Unspecified' ? '' : p.specs.brand, material: p.specs.material, color: p.specs.color === 'Unspecified' ? '' : p.specs.color,
    width: p.specs.dimensions.width, depth: p.specs.dimensions.depth, height: p.specs.dimensions.height,
    city: p.location.city, tags: p.tags.join(', '),
  };
}

const isUrl = (value: string): boolean => /^https?:\/\/\S+\.\S+/.test(value.trim());
const isCount = (value: number): boolean => Number.isInteger(value) && value >= 0;

/** Returns one message per invalid field. An empty object means the draft can be saved. */
export function validateDraft(d: ProductDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const sells = d.offerType !== 'rent';
  const rents = d.offerType !== 'sale';
  if (d.name.trim().length < 3 || d.name.trim().length > 80) errors['name'] = 'Enter a name of 3 to 80 characters.';
  if (d.description.trim().length < 10) errors['description'] = 'Describe the product in at least 10 characters.';
  if (!d.categoryId) errors['categoryId'] = 'Choose a category.';
  if (sells && !(d.salePrice != null && d.salePrice > 0)) errors['salePrice'] = 'Enter a sale price above 0.';
  if (rents && !(d.dailyPrice != null && d.dailyPrice > 0)) errors['dailyPrice'] = 'Enter a daily rental price above 0.';
  if (rents && d.weeklyPrice != null && !(d.weeklyPrice > 0)) errors['weeklyPrice'] = 'The weekly price must be above 0, or leave it empty.';
  if (rents && (!isCount(d.minDays) || d.minDays < 1)) errors['minDays'] = 'The minimum rental is at least 1 day.';
  if (rents && (!isCount(d.maxDays) || d.maxDays < d.minDays)) errors['maxDays'] = 'The maximum cannot be below the minimum.';
  if (rents && !(d.deposit >= 0)) errors['deposit'] = 'The deposit cannot be negative.';
  if (rents && !(d.deliveryFee >= 0)) errors['deliveryFee'] = 'The delivery fee cannot be negative.';
  if (sells && !isCount(d.stockForSale)) errors['stockForSale'] = 'Enter a whole number, 0 or more.';
  if (rents && !isCount(d.stockForRent)) errors['stockForRent'] = 'Enter a whole number, 0 or more.';
  if (d.images.length > MAX_IMAGES) errors['images'] = `Use at most ${MAX_IMAGES} photos.`;
  else if (d.images.some((image) => !isUrl(image.url))) errors['images'] = 'Every photo needs a valid link that starts with http:// or https://.';
  if ([d.width, d.depth, d.height].some((n) => !(n >= 0))) errors['size'] = 'Sizes cannot be negative.';
  return errors;
}

const slugify = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * Builds the full record to save. The live records carry price, stock and rating twice (nested contract fields and
 * flat fields), so both are written here and always agree. When editing, fields the form does not touch are kept.
 */
export function buildRecord(d: ProductDraft, companyId: string, old?: Product): Record<string, unknown> {
  const sells = d.offerType !== 'rent';
  const rents = d.offerType !== 'sale';
  const forSale = sells ? d.stockForSale : 0;
  const forRent = rents ? d.stockForRent : 0;
  const quantity = forSale + forRent;
  // units already sold or rented stay out of the available count when the owner changes the totals
  const taken = old ? Math.max(0, old.quantity - old.availableQuantity) : 0;
  const availableQuantity = Math.max(0, quantity - taken);
  const dims = { width: d.width, depth: d.depth, height: d.height, unit: 'cm' as const };
  const details = [d.material.trim(), dims.width > 0 && dims.depth > 0 && dims.height > 0 ? `${dims.width} × ${dims.depth} × ${dims.height} cm` : '']
    .filter(Boolean).join('; ');
  const terms = d.rentalTerms.split('\n').map((line) => line.trim()).filter(Boolean);
  const sale = sells ? { price: d.salePrice as number, currency: 'JOD' as const } : null;
  const rental = rents
    ? {
        dailyPrice: d.dailyPrice as number, weeklyPrice: d.weeklyPrice, minDays: d.minDays, maxDays: d.maxDays, deposit: d.deposit,
        deliveryFee: d.deliveryFee, lateFeePerDay: old?.rental?.lateFeePerDay ?? 0, earlyReturnPolicy: old?.rental?.earlyReturnPolicy ?? 'no_refund', terms,
      }
    : null;
  const status: ProductStatus = old?.status === 'suspended' ? 'suspended' : d.status;
  return {
    companyId: old?.companyId ?? companyId,
    categoryId: d.categoryId,
    name: d.name.trim(), nameAr: d.nameAr.trim(), slug: slugify(d.name), description: d.description.trim(), descriptionAr: d.descriptionAr.trim(),
    images: d.images.map((image) => ({ url: image.url.trim(), alt: image.alt.trim() || d.name.trim() })),
    avatar: [],
    offerType: d.offerType, sale, rental,
    salePrice: sale ? sale.price : null, dailyRentalPrice: rental ? rental.dailyPrice : null, weeklyRentalPrice: rental ? rental.weeklyPrice : null,
    currency: 'JOD', rentalTerms: rental ? terms.join(' ') : null,
    stock: { forSale, forRent }, quantity, availableQuantity, isAvailable: availableQuantity > 0, isActive: true,
    condition: d.condition, conditionNote: d.conditionNote.trim(),
    specs: { brand: d.brand.trim() || 'Unspecified', material: d.material.trim(), color: d.color.trim() || 'Unspecified', dimensions: dims },
    specifications: { details },
    tags: d.tags.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    location: { city: d.city.trim() },
    rating: old?.rating ?? { avg: 0, count: 0 }, reviewCount: old?.reviewCount ?? 0,
    status,
  };
}
