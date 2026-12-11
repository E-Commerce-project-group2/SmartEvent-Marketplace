// Registration contract (Phase 02): what a new account may submit, and the rules every request must pass.
//
// These rules run in the browser, twice: step by step in the wizard and once more, in full, inside
// AuthService.register() right before anything is created. That is FRONTEND validation. MockAPI does not validate or
// authorize anything, so a person who calls it directly can still write any value (docs/REGISTRATION.md).
//
// Pure functions, no Angular and no API calls, so they can be tested in plain Node.
import type { UserRole } from './auth.models';
import { DELIVERY_CATEGORY_SLUG, SERVICE_CATEGORY_SLUGS, isServiceCategoryKind, isServiceCategorySlug } from './authorization.models';
import type { ServiceCategorySlug } from './authorization.models';
import { GOVERNORATES } from '../data/user-company.models';
import type { BusinessType, EquipmentActivity, Governorate } from '../data/user-company.models';

/** The three types a visitor can register. Admin is never one of them. */
export type PublicAccountType = Exclude<UserRole, 'admin'>;
export const PUBLIC_ACCOUNT_TYPES: readonly PublicAccountType[] = ['customer', 'company', 'service_provider'];

/**
 * Sign-up no longer asks Sale or Rental (the team removed that step): a new equipment company is stored as 'both' and chooses sale or
 * rental for each product in Manage Products. A company that picked one mode earlier keeps it. Every value below is accepted.
 */
export const EQUIPMENT_ACTIVITIES: readonly EquipmentActivity[] = ['sale', 'rent', 'both'];
export const EQUIPMENT_ACTIVITY_LABELS: Record<EquipmentActivity, string> = { sale: 'Sale', rent: 'Rental', both: 'Sale and rental' };

/** One answer to a category-specific question: text, a number, or a list of chosen options. */
export type CategoryAnswer = string | number | string[];
export type CategoryAnswers = Record<string, CategoryAnswer>;

export interface RegistrationAddress {
  line1: string;
  city: string;
  governorate: Governorate;
}

export interface RegistrationBusiness {
  name: string;
  /** Derived by the service from the account type and category; a value sent by the client must match it. */
  businessTypes?: BusinessType[];
  email: string;
  /** Normalised '+962...' */
  phone: string;
  governorate: Governorate;
  city: string;
  address: string;
  description: string;
  /** Image address (https). There is no approved upload API, so a picture is a reference, never an upload. '' = none. */
  logo: string;
  cover: string;
  /** Equipment company: sale, rent or both. */
  equipmentActivity?: EquipmentActivity;
  /** Equipment company: product categories (categories.id of kind product). Optional. */
  specializationCategoryIds?: string[];
  /** Company and provider: trade licence numbers, checked by the administrator before approval. Registration no. is required. */
  commercialRegistrationNo?: string;
  taxNumber?: string;
  /** Company and provider: a picture of the trade licence (commercial register), required, seen by the reviewing admin. */
  licenseDocument?: string;
  /** Company and provider: MIN_GALLERY_PHOTOS to MAX_GALLERY_PHOTOS photos of their work, shown on the public profile and to the admin. */
  gallery?: string[];
  /** Service provider: exactly one categories.id. */
  serviceCategoryId?: string;
  serviceScope?: string;
  coveredLocations?: Governorate[];
  categoryAnswers?: CategoryAnswers;
}

/** The one request AuthService.register() accepts. */
export interface RegisterInput {
  accountType: PublicAccountType;
  name: string;
  email: string;
  /** Already normalised, '+9627XXXXXXXX'. */
  phone: string;
  password: string;
  /** Customer only, optional: image address for the profile picture. */
  avatar?: string;
  /** Customer only, optional: first saved address. More are added later in My Addresses. */
  address?: RegistrationAddress;
  /** Required for company and service_provider accounts, forbidden for customers. */
  company?: RegistrationBusiness;
}

// ---------- category-specific fields ----------
export type CategoryFieldKind = 'text' | 'textarea' | 'number' | 'select' | 'multi';

export interface CategoryField {
  key: string;
  label: string;
  kind: CategoryFieldKind;
  required: boolean;
  options?: readonly string[];
  min?: number;
  max?: number;
  help?: string;
}

const EVENT_TYPES = ['Wedding', 'Engagement', 'Birthday', 'Corporate event', 'Conference', 'Exhibition', 'Graduation', 'Other'] as const;

/**
 * Extra onboarding questions per category (brief section 7). They are PROPOSED profile fields: stored on the company
 * as `categoryProfile`, not an approved shared schema yet. Detailed menus, prices, packages, calendars and fleets
 * belong to the dashboards, never to registration. Keyed by the agreed category slug, not by an invented id.
 */
export const CATEGORY_FIELDS: Record<ServiceCategorySlug, readonly CategoryField[]> = {
  'venue-space-booking': [
    { key: 'venueType', label: 'Venue type', kind: 'select', required: true, options: ['Hall', 'Garden', 'Rooftop', 'Resort', 'Meeting room', 'Outdoor space', 'Other'] },
    { key: 'guestCapacity', label: 'General guest capacity', kind: 'number', required: false, min: 1, max: 20000, help: 'Leave empty if it depends on the event.' },
    { key: 'facilities', label: 'Facilities summary', kind: 'textarea', required: true, max: 300, help: 'For example parking, kitchen, stage, air conditioning.' },
  ],
  'food-catering': [
    { key: 'cuisines', label: 'Cuisine or food specializations', kind: 'multi', required: true, options: ['Arabic', 'Jordanian', 'Levantine', 'International', 'Italian', 'Asian', 'Desserts and sweets', 'Healthy', 'Vegan'] },
    { key: 'cateringTypes', label: 'Catering service types', kind: 'multi', required: true, options: ['Buffet', 'Plated service', 'Live stations', 'Coffee and beverages', 'Boxed meals', 'Desserts'] },
    { key: 'serviceCapacity', label: 'General service capacity (guests)', kind: 'number', required: false, min: 1, max: 20000 },
  ],
  'event-planning': [
    { key: 'eventTypes', label: 'Supported event types', kind: 'multi', required: true, options: EVENT_TYPES },
    { key: 'planningSpecializations', label: 'Planning specializations', kind: 'multi', required: true, options: ['Full planning', 'Day-of coordination', 'Budget planning', 'Vendor management', 'Theme design'] },
    { key: 'organizationScope', label: 'Organization service scope', kind: 'textarea', required: true, max: 300 },
  ],
  'decoration-design': [
    { key: 'decorationStyles', label: 'Decoration styles', kind: 'multi', required: true, options: ['Classic', 'Modern', 'Rustic', 'Floral', 'Luxury', 'Minimalist', 'Traditional'] },
    { key: 'designSpecializations', label: 'Design specializations', kind: 'multi', required: true, options: ['Stage design', 'Table settings', 'Floral arrangements', 'Lighting ambience', 'Entrance and backdrops'] },
    { key: 'settingScope', label: 'Service scope', kind: 'select', required: true, options: ['Indoor', 'Outdoor', 'Indoor and outdoor'] },
  ],
  'photography-media': [
    { key: 'photographySpecializations', label: 'Photography specializations', kind: 'multi', required: true, options: ['Weddings', 'Portraits', 'Corporate', 'Product', 'Drone', 'Event coverage'] },
    { key: 'mediaServices', label: 'Video and media services', kind: 'multi', required: false, options: ['Videography', 'Live streaming', 'Photo booth', 'Editing and albums', 'Highlight reels'] },
    { key: 'eventTypes', label: 'Supported event types', kind: 'multi', required: true, options: EVENT_TYPES },
  ],
  'sound-lighting-technical': [
    { key: 'technicalSpecializations', label: 'Technical specializations', kind: 'multi', required: true, options: ['Sound engineering', 'Stage lighting', 'LED screens', 'Live streaming', 'Special effects'] },
    { key: 'soundServices', label: 'Sound services', kind: 'multi', required: false, options: ['PA systems', 'DJ equipment', 'Microphones', 'Live band sound'] },
    { key: 'lightingServices', label: 'Lighting services', kind: 'multi', required: false, options: ['Stage lighting', 'Ambient lighting', 'Architectural lighting', 'Effects and lasers'] },
    { key: 'capabilities', label: 'Installation and operation', kind: 'multi', required: true, options: ['Installation', 'Operation during the event', 'Dismantling', 'Technical support'] },
  ],
  'transport-delivery-setup': [
    { key: 'setupCapabilities', label: 'Event setup capabilities', kind: 'multi', required: true, options: ['Furniture setup', 'Stage setup', 'Tent and canopy setup', 'Decor installation', 'Full venue setup'] },
    { key: 'assemblyScope', label: 'Assembly and dismantling scope', kind: 'multi', required: true, options: ['Assembly', 'Dismantling'] },
    { key: 'equipmentTypes', label: 'Supported equipment types', kind: 'multi', required: true, options: ['Furniture', 'Sound and lighting', 'Stages', 'Tents', 'Decorations', 'Screens', 'Other'] },
  ],
  delivery: [
    { key: 'cargoTypes', label: 'Supported cargo types', kind: 'multi', required: true, options: ['Furniture', 'Fragile items', 'Electronics', 'Food', 'Large equipment', 'Decorations'] },
    { key: 'outboundDelivery', label: 'Outbound delivery capabilities', kind: 'multi', required: true, options: ['Delivery to venues', 'Same-day delivery', 'Scheduled delivery'] },
    { key: 'returnCollection', label: 'Rental return collection', kind: 'select', required: true, options: ['Yes', 'No'] },
  ],
};

/** Friendly names for the eight categories when the API has no row for one yet (never used to invent an id). */
export const CATEGORY_LABELS: Record<ServiceCategorySlug, string> = {
  'venue-space-booking': 'Venue & Space Booking',
  'food-catering': 'Food & Catering',
  'event-planning': 'Event Planning & Organization',
  'decoration-design': 'Decoration & Design',
  'photography-media': 'Photography & Media',
  'sound-lighting-technical': 'Sound, Lighting & Technical Setup',
  'transport-delivery-setup': 'Transportation & Setup',
  delivery: 'Delivery',
};

/** The legacy business types derived from the type of account, so a client cannot pick its own. */
export function businessTypesFor(type: PublicAccountType, slug: ServiceCategorySlug | null): BusinessType[] {
  if (type === 'company') return ['equipment'];
  if (type !== 'service_provider' || !slug) return [];
  if (slug === 'venue-space-booking') return ['venue'];
  if (slug === 'food-catering') return ['catering'];
  return ['services'];
}

// ---------- the facts validation needs from the shared catalog ----------
export interface CatalogCategory {
  id: string;
  slug: string;
  kind: string;
  isActive: boolean;
  name?: string;
}

export interface RegistrationCatalog {
  categories: readonly CatalogCategory[];
}

export const isActiveServiceRow = (c: CatalogCategory): boolean => isServiceCategoryKind(c.kind) && c.isActive && isServiceCategorySlug(c.slug);

/** The service category row for a slug, or null while the API has none (Delivery before CAT-03). */
export const serviceRowFor = (catalog: RegistrationCatalog, slug: ServiceCategorySlug): CatalogCategory | null =>
  catalog.categories.find((c) => c.slug === slug && isActiveServiceRow(c)) ?? null;

// ---------- field rules (no backslashes: plain character classes) ----------
const spaceless = (v: string): string => v.split(' ').join('').split('-').join('');
export const EMAIL_RULE = /^[^ @]+@[^ @]+[.][^ @]{2,}$/;
const JO_MOBILE = /^(?:[+]962|00962|0)7[789][0-9]{7}$/;
/** A business phone is an Amman landline: 06 and seven digits (the team's rule; a mobile 07 number is not a business number). */
const JO_BUSINESS = /^(?:[+]962|00962|0)6[0-9]{7}$/;
const IMAGE_URL = /^https?:[/][/][^ ]+$/;
/** Largest uploaded picture kept in a text field, in characters (about 150 KB), so one MockAPI row stays light. */
export const MAX_IMAGE_DATA_LENGTH = 200_000;
/** Photos a company or provider adds at sign-up, so the admin sees their work. Kept small: every photo is text inside one MockAPI row. */
export const MAX_GALLERY_PHOTOS = 4;
/** More than one photo is required at sign-up, so the admin can judge the business. */
export const MIN_GALLERY_PHOTOS = 2;
/** Commercial (trade) registration number: letters, digits and dashes, 3 to 30. */
export const COMMERCIAL_REG_RULE = /^[A-Za-z0-9-]{3,30}$/;
/** Tax number: digits only, 6 to 15. Optional ('' = not given). */
export const TAX_NUMBER_RULE = /^[0-9]{6,15}$/;
const IMAGE_DATA = /^data:image[/](?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const NORMALISED = /^[+]9627[789][0-9]{7}$/;

export const isEmail = (v: string): boolean => EMAIL_RULE.test(v.trim());
export const isJordanMobile = (v: string): boolean => JO_MOBILE.test(spaceless(v));
export const isBusinessPhone = (v: string): boolean => JO_BUSINESS.test(spaceless(v));
/** An image link (http/https, up to 500 characters) or a picture uploaded from the computer and stored as a data address. */
export const isImageReference = (v: string): boolean =>
  v === '' || (v.length <= 500 && IMAGE_URL.test(v)) || (v.length <= MAX_IMAGE_DATA_LENGTH && IMAGE_DATA.test(v));
/** A password Firebase accepts (6+) that is also at least 8 with a letter and a number (this app's rule). */
export const isStrongPassword = (v: string): boolean => v.length >= 8 && v.length <= 128 && /[A-Za-z]/.test(v) && /[0-9]/.test(v);
/** '079 123 4567' -> '+962791234567' and '06 123 4567' -> '+96261234567'. Anything that is not a Jordan number is returned unchanged. */
export function normalizeJordanNumber(raw: string): string {
  const v = spaceless(raw);
  if (v.startsWith('+962')) return v;
  if (v.startsWith('00962')) return `+${v.slice(2)}`;
  if (v.startsWith('0')) return `+962${v.slice(1)}`;
  return v;
}

/** Keys that must never be written to a draft, a log or storage. */
const SECRET_KEYS = ['password', 'confirm', 'confirmPassword', 'token', 'idToken'];

/** A copy of the wizard values that is safe to keep in sessionStorage: no password, at any depth. */
export function sanitizeDraft<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => sanitizeDraft(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (!SECRET_KEYS.includes(k)) out[k] = sanitizeDraft(v);
    return out as T;
  }
  return value;
}

/** Maps the first problem of a rejected request to the stable error code the sign-up page reacts to. */
export function registrationErrorCode(issues: readonly RegistrationIssue[]): string {
  const f = issues[0]?.field ?? '';
  if (f === 'accountType') return 'auth/invalid-account-type';
  if (f === 'company' && /required/i.test(issues[0]?.message ?? '')) return 'auth/missing-company';
  if (f === 'company.serviceCategoryId') return 'auth/invalid-category';
  return 'auth/invalid-registration';
}

export interface RegistrationIssue {
  field: string;
  message: string;
}

const len = (v: unknown, min: number, max: number): boolean => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;

/** A picture file chosen from the computer (before it is shrunk, see image-upload.ts). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const isAcceptableImageFile = (file: { type: string; size: number }): boolean => IMAGE_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_IMAGE_BYTES;

function checkAnswers(slug: ServiceCategorySlug, answers: unknown, out: RegistrationIssue[]): void {
  const fields = CATEGORY_FIELDS[slug];
  const given = (answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {}) as Record<string, unknown>;
  const known = new Set(fields.map((f) => f.key));
  for (const key of Object.keys(given)) if (!known.has(key)) out.push({ field: `categoryAnswers.${key}`, message: 'This answer does not belong to the chosen category.' });
  for (const f of fields) {
    const v = given[f.key];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    const at = `categoryAnswers.${f.key}`;
    if (empty) {
      if (f.required) out.push({ field: at, message: `${f.label} is required.` });
      continue;
    }
    if (f.kind === 'number') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < (f.min ?? 1) || v > (f.max ?? 100000)) out.push({ field: at, message: `${f.label} must be a whole number between ${f.min ?? 1} and ${f.max ?? 100000}.` });
    } else if (f.kind === 'select') {
      if (typeof v !== 'string' || !f.options?.includes(v)) out.push({ field: at, message: `Choose a valid option for ${f.label}.` });
    } else if (f.kind === 'multi') {
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !f.options?.includes(x)) || new Set(v).size !== v.length) out.push({ field: at, message: `Choose valid options for ${f.label}.` });
    } else if (typeof v !== 'string' || v.trim().length > (f.max ?? 300) || (f.required && v.trim().length < 2)) {
      out.push({ field: at, message: `${f.label} must be 2 to ${f.max ?? 300} characters.` });
    }
  }
}

/** The category questions answered in a profile edit follow exactly the registration rules (Phase 08, COMP-09). */
export function validateCategoryAnswers(slug: ServiceCategorySlug, answers: unknown): RegistrationIssue[] {
  const out: RegistrationIssue[] = [];
  checkAnswers(slug, answers, out);
  return out;
}

/**
 * Validates a whole registration request. Returns every problem (empty list = valid). It checks the shape, the role,
 * the category against the SHARED catalog, the business activity, the relationship between the account type and the
 * business data, and that nothing privileged (status, ids, ownership, admin) is being smuggled in.
 */
export function validateRegistration(input: RegisterInput, catalog: RegistrationCatalog): RegistrationIssue[] {
  const out: RegistrationIssue[] = [];
  const add = (field: string, message: string): void => void out.push({ field, message });
  const raw = input as unknown as Record<string, unknown>;

  // nothing outside the contract: a status, role override, id or owner cannot ride along
  const allowedTop = new Set(['accountType', 'name', 'email', 'phone', 'password', 'avatar', 'address', 'company']);
  for (const key of Object.keys(raw)) if (!allowedTop.has(key)) add(key, 'This field cannot be submitted.');

  if (!PUBLIC_ACCOUNT_TYPES.includes(input.accountType)) {
    add('accountType', 'This account type cannot be registered here.');
    return out; // nothing else makes sense without a valid type
  }
  if (!len(input.name, 2, 60)) add('name', 'Enter your full name (2 to 60 characters).');
  if (typeof input.email !== 'string' || !isEmail(input.email) || input.email.length > 120) add('email', 'Enter a valid email address.');
  if (typeof input.phone !== 'string' || !NORMALISED.test(input.phone)) add('phone', 'Enter a Jordanian mobile number, for example 079 123 4567.');
  if (typeof input.password !== 'string' || !isStrongPassword(input.password)) add('password', 'Use at least 8 characters with a letter and a number.');

  if (input.accountType === 'customer') {
    if (input.company !== undefined) add('company', 'A customer account has no company.');
    if (input.avatar !== undefined && !isImageReference(input.avatar)) add('avatar', 'Choose a JPG, PNG or WEBP picture.');
    const a = input.address;
    if (a !== undefined) {
      if (!len(a.line1, 5, 120)) add('address.line1', 'Enter the street address (5 to 120 characters).');
      if (!len(a.city, 2, 60)) add('address.city', 'Enter the city.');
      if (!GOVERNORATES.includes(a.governorate)) add('address.governorate', 'Choose a governorate.');
    }
    return out;
  }

  // ----- business accounts -----
  if (input.avatar !== undefined || input.address !== undefined) add('avatar', 'Only a customer account takes a personal address here.');
  const b = input.company;
  if (!b) {
    add('company', 'Business details are required for this account type.');
    return out;
  }
  const braw = b as unknown as Record<string, unknown>;
  const allowedBusiness = new Set(['name', 'businessTypes', 'email', 'phone', 'governorate', 'city', 'address', 'description', 'logo', 'cover', 'equipmentActivity', 'specializationCategoryIds', 'commercialRegistrationNo', 'taxNumber', 'licenseDocument', 'gallery', 'serviceCategoryId', 'serviceScope', 'coveredLocations', 'categoryAnswers']);
  for (const key of Object.keys(braw)) if (!allowedBusiness.has(key)) add(`company.${key}`, 'This field cannot be submitted.');

  if (!len(b.name, 2, 80)) add('company.name', 'Enter the business name (2 to 80 characters).');
  if (typeof b.email !== 'string' || !isEmail(b.email)) add('company.email', 'Enter a valid business email.');
  if (typeof b.phone !== 'string' || !/^[+]9626[0-9]{7}$/.test(b.phone)) add('company.phone', 'Enter the business phone starting with 06, for example 06 123 4567.');
  if (!GOVERNORATES.includes(b.governorate)) add('company.governorate', 'Choose a governorate.');
  if (!len(b.city, 2, 60)) add('company.city', 'Enter the city.');
  if (!len(b.address, 5, 120)) add('company.address', 'Enter the business address (5 to 120 characters).');
  if (!len(b.description, 20, 500)) add('company.description', 'Describe the business in 20 to 500 characters.');
  if (!isImageReference(b.logo ?? '')) add('company.logo', 'Choose a JPG, PNG or WEBP picture.');
  if (!isImageReference(b.cover ?? '')) add('company.cover', 'Choose a JPG, PNG or WEBP picture.');
  // Both kinds of business: the trade licence and several photos, so the administrator can decide before approval.
  if (typeof b.commercialRegistrationNo !== 'string' || !COMMERCIAL_REG_RULE.test(b.commercialRegistrationNo.trim())) add('company.commercialRegistrationNo', 'Enter the commercial registration number (3 to 30 letters, digits or dashes).');
  if (b.taxNumber !== undefined && (typeof b.taxNumber !== 'string' || (b.taxNumber !== '' && !TAX_NUMBER_RULE.test(b.taxNumber)))) add('company.taxNumber', 'Enter the tax number using 6 to 15 digits, or leave it empty.');
  if (typeof b.licenseDocument !== 'string' || b.licenseDocument === '' || !isImageReference(b.licenseDocument)) add('company.licenseDocument', 'Add a picture of your trade licence (JPG, PNG or WEBP).');
  const gallery = b.gallery ?? [];
  if (!Array.isArray(gallery) || gallery.length < MIN_GALLERY_PHOTOS || gallery.length > MAX_GALLERY_PHOTOS || gallery.some((g) => typeof g !== 'string' || g === '' || !isImageReference(g))) add('company.gallery', `Add ${MIN_GALLERY_PHOTOS} to ${MAX_GALLERY_PHOTOS} JPG, PNG or WEBP photos of your work.`);

  if (input.accountType === 'company') {
    if (b.serviceCategoryId !== undefined) add('company.serviceCategoryId', 'An equipment company has no service category.');
    if (b.serviceScope !== undefined || b.coveredLocations !== undefined || b.categoryAnswers !== undefined) add('company', 'Service provider details do not apply to an equipment company.');
    if (!b.equipmentActivity || !EQUIPMENT_ACTIVITIES.includes(b.equipmentActivity)) add('company.equipmentActivity', 'Choose sale, rental or both.');
    const want = businessTypesFor('company', null);
    if (b.businessTypes !== undefined && JSON.stringify(b.businessTypes) !== JSON.stringify(want)) add('company.businessTypes', 'An equipment company sells or rents equipment only.');
    const spec = b.specializationCategoryIds ?? [];
    const productIds = new Set(catalog.categories.filter((c) => c.kind === 'product' && c.isActive).map((c) => c.id));
    if (!Array.isArray(spec) || spec.length > 10 || new Set(spec).size !== spec.length || spec.some((id) => !productIds.has(id))) add('company.specializationCategoryIds', 'Choose equipment categories from the list (up to 10).');
    return out;
  }

  // ----- service provider -----
  if (b.equipmentActivity !== undefined || b.specializationCategoryIds !== undefined) add('company', 'Equipment details do not apply to a service provider.');
  const row = typeof b.serviceCategoryId === 'string' ? catalog.categories.find((c) => c.id === b.serviceCategoryId) : undefined;
  if (!b.serviceCategoryId) {
    add('company.serviceCategoryId', 'Choose exactly one service category.');
    return out;
  }
  if (!row || !isActiveServiceRow(row)) {
    // the Delivery row does not exist yet (CAT-03): there is nothing valid to choose, and category 7 is never a stand-in
    add('company.serviceCategoryId', 'This category is not available. Choose one of the listed categories.');
    return out;
  }
  const slug = row.slug as ServiceCategorySlug;
  const want = businessTypesFor('service_provider', slug);
  if (b.businessTypes !== undefined && JSON.stringify(b.businessTypes) !== JSON.stringify(want)) add('company.businessTypes', 'The business type follows the chosen category.');
  if (!len(b.serviceScope, 10, 300)) add('company.serviceScope', 'Describe your service scope (10 to 300 characters).');
  const loc = b.coveredLocations ?? [];
  if (!Array.isArray(loc) || loc.length === 0 || loc.length > GOVERNORATES.length || new Set(loc).size !== loc.length || loc.some((g) => !GOVERNORATES.includes(g))) {
    add('company.coveredLocations', 'Choose at least one covered governorate.');
  }
  checkAnswers(slug, b.categoryAnswers, out);
  return out;
}

/** Number of eight categories that currently have a usable row in the shared catalog. */
export const availableCategoryCount = (catalog: RegistrationCatalog): number =>
  SERVICE_CATEGORY_SLUGS.filter((s) => serviceRowFor(catalog, s) !== null).length;

export { DELIVERY_CATEGORY_SLUG };
