import type { Product, ProductOfferType } from '../../../core/models/product.model';
import { MAX_IMAGES } from '../../../core/services/product-record';
import { packageProblems } from './package-rules';
import type { PackageItem } from './package-rules';

/**
 * PROD-12 storage (open decision 29, option 1): an equipment package is a record in `products` with `isPackage: true` and
 * `package.items[{ productId, quantity }]`. It stores NO price and NO stock: both are always worked out from the components
 * (package-rules.ts), so a package can never drift from its products. `sale`, `rental` and `stock` are empty on purpose, so
 * no existing flow (cart, orders, rentals, admin lists) can treat a package as a single product. ProductService.list() hides
 * packages; listPackages() returns them. Nothing is written until a company saves a package.
 */
export interface PackageDraft {
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  photoUrl: string;
  status: 'published' | 'draft';
  items: PackageItem[];
}

export function emptyPackageDraft(): PackageDraft {
  return { name: '', nameAr: '', description: '', descriptionAr: '', photoUrl: '', status: 'published', items: [{ productId: '', quantity: 1 }, { productId: '', quantity: 1 }] };
}

export function packageToDraft(p: Product): PackageDraft {
  return {
    name: p.name, nameAr: p.nameAr, description: p.description, descriptionAr: p.descriptionAr, photoUrl: p.images[0]?.url ?? '',
    status: p.status === 'draft' ? 'draft' : 'published', items: (p.package?.items ?? []).map((item) => ({ ...item })),
  };
}

const isUrl = (value: string): boolean => /^https?:\/\/\S+\.\S+/.test(value.trim());

/** One message per invalid field; an empty object means the package can be saved. `products` are the company's own products. */
export function validatePackage(d: PackageDraft, products: readonly Product[], companyId: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.name.trim().length < 3 || d.name.trim().length > 80) errors['name'] = 'Enter a name of 3 to 80 characters.';
  if (d.description.trim().length < 10 || d.description.trim().length > 2000) errors['description'] = 'Describe the package in 10 to 2000 characters.';
  if (d.nameAr.trim().length > 80) errors['nameAr'] = 'The Arabic name can have at most 80 characters.';
  if (d.photoUrl.trim() && !isUrl(d.photoUrl)) errors['photo'] = 'The photo needs a valid link that starts with http:// or https://.';
  const items = d.items.filter((item) => item.productId);
  if (d.items.some((item) => !item.productId)) errors['items'] = 'Choose a product on every line, or remove the empty line.';
  else {
    const problems = packageProblems(items, products, companyId);
    if (problems.length) errors['items'] = problems[0];
  }
  return errors;
}

/** What a package offers, from its components: sale only if every component is for sale, rental only if every one is for rent. */
export function packageOfferType(items: readonly PackageItem[], products: readonly Product[]): ProductOfferType | null {
  const parts = items.map((item) => products.find((p) => p.id === item.productId));
  if (!parts.length || parts.some((p) => !p)) return null;
  const sale = parts.every((p) => !!p!.sale);
  const rent = parts.every((p) => !!p!.rental);
  return sale && rent ? 'both' : sale ? 'sale' : rent ? 'rent' : null;
}

/** The record to save. The category is the first component's (a package has no category of its own). */
export function buildPackageRecord(d: PackageDraft, companyId: string, products: readonly Product[], old?: Product): Record<string, unknown> {
  const items = d.items.filter((item) => item.productId).map((item) => ({ productId: item.productId, quantity: Number(item.quantity) }));
  const first = products.find((p) => p.id === items[0]?.productId);
  const name = d.name.trim();
  const status = old && ['suspended', 'archived', 'pending'].includes(old.status) ? old.status : d.status;
  const dims = { width: 0, depth: 0, height: 0, unit: 'cm' as const };
  return {
    companyId: old?.companyId ?? companyId,
    categoryId: first?.categoryId ?? '',
    name, nameAr: d.nameAr.trim(), slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    description: d.description.trim(), descriptionAr: d.descriptionAr.trim(),
    images: d.photoUrl.trim() ? [{ url: d.photoUrl.trim(), alt: name }].slice(0, MAX_IMAGES) : [],
    avatar: [],
    offerType: packageOfferType(items, products) ?? 'sale',
    sale: null, rental: null, salePrice: null, dailyRentalPrice: null, weeklyRentalPrice: null, currency: 'JOD', rentalTerms: null,
    stock: { forSale: 0, forRent: 0 }, quantity: 0, availableQuantity: 0, isAvailable: false, isActive: status !== 'archived',
    condition: 'good', conditionNote: '',
    specs: { brand: 'Unspecified', material: '', color: 'Unspecified', dimensions: dims },
    specifications: { details: `Package of ${items.reduce((n, i) => n + i.quantity, 0)} units` },
    tags: ['package'], location: { city: first?.location?.city ?? '' },
    rating: old?.rating ?? { avg: 0, count: 0 }, reviewCount: old?.reviewCount ?? 0,
    status,
    isPackage: true,
    package: { items },
  };
}
