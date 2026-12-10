/**
 * Pure rules for the company directory, the public profile, the profile editor and the search contract (Phase 08:
 * COMP-04, 05, 06, 08, 09, 10, SRCH-03). No Angular, no API: testable in plain Node.
 *
 * Everything here is FRONTEND logic. MockAPI neither validates nor authorizes, so these checks stop mistakes and
 * misuse through this app, not a person who calls the API directly (docs/AUTHORIZATION.md).
 */
import { SERVICE_CATEGORY_SLUGS, isServiceCategoryKind, isServiceCategorySlug } from '../auth/authorization.models';
import type { ServiceCategorySlug } from '../auth/authorization.models';
import { CATEGORY_FIELDS, CATEGORY_LABELS, EQUIPMENT_ACTIVITY_LABELS, businessTypesFor, isBusinessPhone, isEmail, isImageReference, isJordanMobile, normalizeJordanNumber, validateCategoryAnswers } from '../auth/registration.models';
import { BUSINESS_TYPES, GOVERNORATES } from './user-company.models';
import type { BusinessProfile, BusinessType, CompanyRecord, CompanyType, EquipmentActivity, Governorate } from './user-company.models';

export const COMPANY_TYPE_LABELS: Record<CompanyType, string> = { equipment_company: 'Equipment company', service_provider: 'Service provider' };

/** The page that lists approved Delivery providers (COMP-10). Reserved: no company can take this slug. */
export const DELIVERY_DIRECTORY_PATH = 'delivery-partners';
export const RESERVED_COMPANY_SLUGS: readonly string[] = [DELIVERY_DIRECTORY_PATH];

// ---------- kind, category, activity ----------

/** The stored type wins; an older row without one is an equipment company only when every business type is `equipment`. */
export function companyKind(c: Pick<CompanyRecord, 'companyType' | 'businessTypes'>): CompanyType {
  if (c.companyType === 'equipment_company' || c.companyType === 'service_provider') return c.companyType;
  return c.businessTypes.length > 0 && c.businessTypes.every((t) => t === 'equipment') ? 'equipment_company' : 'service_provider';
}

export interface CatalogRow {
  id: string;
  slug: string;
  kind: string;
  isActive: boolean;
  name?: string;
}

/** The agreed slug of the provider's category, from the REAL category row; null when the company has none or the row is gone. */
export function categorySlugOf(c: Pick<CompanyRecord, 'serviceCategoryId'>, rows: readonly CatalogRow[]): ServiceCategorySlug | null {
  if (!c.serviceCategoryId) return null;
  const row = rows.find((r) => r.id === c.serviceCategoryId && isServiceCategoryKind(r.kind));
  return row && isServiceCategorySlug(row.slug) ? row.slug : null;
}

export const categoryLabel = (slug: ServiceCategorySlug | null): string => (slug ? CATEGORY_LABELS[slug] : '');
export const activityLabel = (a: EquipmentActivity | null | undefined): string => (a ? EQUIPMENT_ACTIVITY_LABELS[a] : '');

export interface CategoryOption {
  slug: ServiceCategorySlug;
  label: string;
  /** The real categories.id, or null while the shared resource has no row (Delivery before CAT-03). */
  id: string | null;
}

/** All eight approved categories, each tied to its real row when there is one. Nothing is stood in for a missing row. */
export function categoryOptions(rows: readonly CatalogRow[]): CategoryOption[] {
  return SERVICE_CATEGORY_SLUGS.map((slug) => ({ slug, label: CATEGORY_LABELS[slug], id: rows.find((r) => r.slug === slug && isServiceCategoryKind(r.kind) && r.isActive)?.id ?? null }));
}

// ---------- category-specific profile (COMP-09) ----------

export interface ProfileRow {
  label: string;
  value: string;
}

/** The answers given at registration, as label/value pairs in the order of the registration questions. Empty answers are skipped. */
export function categoryProfileRows(slug: ServiceCategorySlug | null, profile: CompanyRecord['categoryProfile']): ProfileRow[] {
  if (!slug || !profile) return [];
  return CATEGORY_FIELDS[slug].flatMap((f) => {
    const v = profile[f.key];
    const text = Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v);
    return text.trim() ? [{ label: f.label, value: text }] : [];
  });
}

// ---------- profile edit validation (COMP-06) ----------

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const text = (v: unknown, min: number, max: number): boolean => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
const http = (v: unknown): boolean => typeof v === 'string' && (v === '' || (v.length <= 300 && /^https?:[/][/][^ ]+$/.test(v)));

/**
 * Every problem in an owner edit, as readable messages (empty list = valid). `patch` holds only the fields being changed;
 * `current` is the stored company, which decides what is allowed (equipment company or provider, which category).
 */
export function validateProfilePatch(patch: Partial<BusinessProfile>, current: CompanyRecord, slug: ServiceCategorySlug | null): string[] {
  const out: string[] = [];
  const has = (k: keyof BusinessProfile): boolean => patch[k] !== undefined;
  const kind = companyKind(current);
  const year = new Date().getFullYear();

  if (has('name') && !text(patch.name, 2, 80)) out.push('Company name must be 2 to 80 characters.');
  if (has('legalName') && !(typeof patch.legalName === 'string' && patch.legalName.length <= 120)) out.push('Legal name can have at most 120 characters.');
  if (has('tagline') && !(typeof patch.tagline === 'string' && patch.tagline.length <= 100)) out.push('The tagline can have at most 100 characters.');
  if (has('description') && !text(patch.description, 20, 1500)) out.push('The description must be 20 to 1500 characters.');
  if (has('logo') && !(typeof patch.logo === 'string' && patch.logo !== '' && isImageReference(patch.logo))) out.push('The logo must be an image link starting with http:// or https://.');
  if (has('cover') && !(typeof patch.cover === 'string' && isImageReference(patch.cover))) out.push('The cover must be an image link starting with http:// or https://.');

  if (has('gallery')) {
    const g = patch.gallery;
    if (!Array.isArray(g) || g.length > 20 || g.some((x) => typeof x !== 'string' || x === '' || !isImageReference(x))) out.push('The gallery can hold up to 20 image links starting with http:// or https://.');
  }
  if (has('portfolio')) {
    const p = patch.portfolio;
    const bad = !Array.isArray(p) || p.length > 30 || p.some((i) => !i || !text(i.title, 1, 80) || !(typeof i.description === 'string' && i.description.length <= 400) || !isImageReference(i.image ?? '') || !(typeof i.eventType === 'string' && i.eventType.length <= 40) || !Number.isInteger(i.year) || i.year < 1990 || i.year > year || typeof i.id !== 'string' || !i.id);
    if (bad) out.push('Every portfolio item needs a title (up to 80), a valid image link, a year from 1990 and short texts; at most 30 items.');
  }

  if (has('contact')) {
    const c = patch.contact;
    if (!c || typeof c !== 'object') out.push('Contact details are invalid.');
    else {
      if (c.email !== '' && !(typeof c.email === 'string' && isEmail(c.email))) out.push('Enter a valid business email.');
      if (c.phone !== '' && !(typeof c.phone === 'string' && isBusinessPhone(normalizeJordanNumber(c.phone)))) out.push('Enter a Jordanian business phone, for example 06 123 4567 or 079 123 4567.');
      if (c.whatsapp !== '' && !(typeof c.whatsapp === 'string' && isJordanMobile(normalizeJordanNumber(c.whatsapp)))) out.push('The WhatsApp number must be a Jordanian mobile number.');
      if (!http(c.website)) out.push('The website must start with http:// or https://.');
    }
  }
  if (has('social')) {
    const s = patch.social;
    if (!s || [s.instagram, s.facebook, s.tiktok].some((v) => typeof v !== 'string' || v.length > 100)) out.push('Social media entries can have at most 100 characters.');
  }
  if (has('address')) {
    const a = patch.address;
    if (!a || typeof a !== 'object') out.push('The address is invalid.');
    else {
      if (!text(a.city, 1, 60)) out.push('Enter the city (up to 60 characters).');
      if (!GOVERNORATES.includes(a.governorate)) out.push('Choose a governorate from the list.');
      if (typeof a.line1 !== 'string' || a.line1.length > 120) out.push('The street address can have at most 120 characters.');
      if (a.lat !== null && !(typeof a.lat === 'number' && a.lat >= -90 && a.lat <= 90)) out.push('Latitude must be between -90 and 90.');
      if (a.lng !== null && !(typeof a.lng === 'number' && a.lng >= -180 && a.lng <= 180)) out.push('Longitude must be between -180 and 180.');
    }
  }
  if (has('serviceAreas')) {
    const s = patch.serviceAreas;
    const bad = !Array.isArray(s) || new Set(s).size !== s.length || s.some((g) => !GOVERNORATES.includes(g as Governorate));
    if (bad) out.push('Choose covered governorates from the list.');
    else if (kind === 'service_provider' && s.length === 0) out.push('A service provider must cover at least one governorate.');
  }
  if (has('workingHours')) {
    const w = patch.workingHours;
    const bad = !Array.isArray(w) || w.length !== 7 || DAYS.some((d) => w.filter((h) => h?.day === d).length !== 1) ||
      w.some((h) => (h.closed ? false : !HHMM.test(h.open) || !HHMM.test(h.close) || h.open >= h.close));
    if (bad) out.push('Working hours need all seven days; an open day needs an opening time before its closing time (HH:mm).');
  }
  if (has('foundedYear') && patch.foundedYear !== null && !(Number.isInteger(patch.foundedYear) && (patch.foundedYear as number) >= 1900 && (patch.foundedYear as number) <= year)) out.push(`The founding year must be between 1900 and ${year}.`);
  if (has('offersDelivery') && typeof patch.offersDelivery !== 'boolean') out.push('Offers delivery must be yes or no.');
  if (has('languages')) {
    const l = patch.languages;
    if (!Array.isArray(l) || l.length === 0 || new Set(l).size !== l.length || l.some((x) => x !== 'en' && x !== 'ar')) out.push('Choose English, Arabic or both as languages.');
  }

  // the business type follows the account type and category: it is derived, never chosen
  if (has('businessTypes')) {
    const t = patch.businessTypes;
    const valid = Array.isArray(t) && t.length > 0 && t.every((x) => BUSINESS_TYPES.includes(x as BusinessType));
    if (!valid) out.push('Choose at least one valid business type.');
    else if (kind === 'equipment_company' && JSON.stringify(t) !== JSON.stringify(['equipment'])) out.push('An equipment company keeps the equipment business type.');
    else if (kind === 'service_provider' && (t as BusinessType[]).includes('equipment')) out.push('A service provider cannot take the equipment business type.');
    else if (kind === 'service_provider' && slug && JSON.stringify(t) !== JSON.stringify(businessTypesFor('service_provider', slug))) out.push('The business type follows the service category.');
  }

  if (has('serviceScope')) {
    if (kind !== 'service_provider') out.push('Only a service provider has a service scope.');
    else if (!text(patch.serviceScope, 10, 300)) out.push('Describe the service scope in 10 to 300 characters.');
  }
  if (has('categoryProfile')) {
    if (kind !== 'service_provider' || !slug) out.push('Category details belong to a service provider with a service category.');
    else out.push(...validateCategoryAnswers(slug, patch.categoryProfile).map((i) => i.message));
  }
  if (has('specializationCategoryIds')) {
    const s = patch.specializationCategoryIds;
    if (kind !== 'equipment_company') out.push('Only an equipment company has equipment specialisations.');
    else if (!Array.isArray(s) || s.length > 10 || new Set(s).size !== s.length || s.some((id) => typeof id !== 'string' || !id)) out.push('Choose up to 10 equipment categories.');
  }
  return out;
}

// ---------- search contract (COMP-08, SRCH-03) ----------

/** What a search over companies can filter by. Every filter is optional. */
export interface CompanySearchQuery {
  text?: string;
  /** Equipment Company or Service Provider. */
  companyType?: CompanyType | '';
  /** Legacy business type (equipment, venue, catering, services). */
  businessType?: BusinessType | '';
  /** categories.id of one service category (a provider's category). */
  categoryId?: string;
  /** Equipment companies that sell, rent or do both. */
  activity?: EquipmentActivity | '';
  governorate?: Governorate | '';
  city?: string;
  sort?: 'rating' | 'popularity' | 'name' | 'newest';
}

/**
 * One result of a company search, as a provider for the advanced search page. `price` is deliberately absent: a company
 * has no price, so a price sort does not apply to this provider.
 */
export interface CompanySearchHit {
  kind: 'company';
  id: string;
  slug: string;
  name: string;
  companyType: CompanyType;
  businessTypes: BusinessType[];
  serviceCategoryId: string | null;
  equipmentActivity: EquipmentActivity | null;
  city: string;
  governorate: Governorate;
  serviceAreas: Governorate[];
  logo: string;
  tagline: string;
  /** 0 to 5; 0 with `reviewCount` 0 means "no reviews", not a bad rating. */
  rating: number;
  reviewCount: number;
  /** Route of the public profile. */
  link: string;
}

export const toSearchHit = (c: CompanyRecord): CompanySearchHit => ({
  kind: 'company', id: c.id, slug: c.slug, name: c.name, companyType: companyKind(c), businessTypes: c.businessTypes,
  serviceCategoryId: c.serviceCategoryId ?? null, equipmentActivity: c.equipmentActivity ?? null,
  city: c.address.city, governorate: c.address.governorate, serviceAreas: c.serviceAreas, logo: c.logo, tagline: c.tagline,
  rating: c.rating, reviewCount: c.reviewCount, link: `/companies/${c.slug}`,
});

/** The contract the advanced search page (SearchService) can call: it needs `search()` and nothing else. */
export interface CompanySearchProvider {
  readonly id: 'companies';
  search(query?: CompanySearchQuery): Promise<CompanySearchHit[]>;
}
