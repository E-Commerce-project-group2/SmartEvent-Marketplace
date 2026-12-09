/**
 * CAT-03: the eight service-provider categories (Updated Team Work Packages, revision 02). Seven are the existing service
 * categories (kind service) and the eighth is Delivery & Logistics (kind delivery). Delivery is a category, not a fifth role.
 *
 * Pure functions on the rows returned by CategoryService.list(), so the rules can be tested without Angular. They compare
 * `kind` as plain text, so they work before and after the shared Category.kind type gains 'delivery' (see
 * docs/MOCKAPI-PRODUCTS-CATEGORIES.md, "Proposed extension"). Nothing here calls MockAPI.
 */

/** The slug of the live Delivery row (categories id 15, kind `service`, created with Tariq's approval). Everything that looks Delivery up uses this one value. */
export const DELIVERY_CATEGORY_SLUG = 'delivery';
/** The existing category 7 "Transport, Delivery & Setup Services": event transport and installation. It stays separate from Delivery. */
export const EVENT_TRANSPORT_CATEGORY_SLUG = 'transport-delivery-setup';
export const PROVIDER_CATEGORY_COUNT = 8;

/** The kinds that bookable services use (Dana's pages). */
const SERVICE_KINDS = ['service', 'venue', 'catering'];

export interface CategoryRow {
  id: string;
  kind: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
}

function inOrder<T extends CategoryRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id));
}

/** Delivery is a service category (kind `service`, slug `delivery`) unless Tariq approves a separate kind `delivery`; both are recognised. */
export function isDeliveryCategory(row: Pick<CategoryRow, 'kind'> & { slug?: string }): boolean {
  return row.kind === 'delivery' || row.slug === DELIVERY_CATEGORY_SLUG;
}

/** Categories a bookable service can be listed under. Delivery is not one of them. */
export function serviceCategories<T extends CategoryRow>(rows: T[]): T[] {
  return inOrder(rows.filter((row) => row.isActive && SERVICE_KINDS.includes(row.kind)));
}

export function deliveryCategory<T extends CategoryRow>(rows: T[]): T | null {
  return inOrder(rows.filter((row) => row.isActive && isDeliveryCategory(row)))[0] ?? null;
}

/** The categories a service provider can choose from at registration: the service categories plus Delivery. Active ones only. */
export function providerCategories<T extends CategoryRow>(rows: T[]): T[] {
  return inOrder(rows.filter((row) => row.isActive && (SERVICE_KINDS.includes(row.kind) || isDeliveryCategory(row))));
}

/** True when all eight provider categories are present and active (the live catalog has seven until Delivery is added). */
export function hasAllProviderCategories(rows: CategoryRow[]): boolean {
  return providerCategories(rows).length === PROVIDER_CATEGORY_COUNT;
}
