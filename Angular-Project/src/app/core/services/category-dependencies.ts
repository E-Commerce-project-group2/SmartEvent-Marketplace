/**
 * Safe category deletion: pure rules, no HTTP. category.service.ts reads the six sources (one call per source,
 * through the existing service of each owner) and hands the plain arrays to the matcher below; this file only
 * decides what the data means, never how to fetch it.
 *
 * Sources, per docs/API-CONTRACTS.md and Tareq's docs/MOCKAPI-USERS-COMPANIES.md (no invented field or relationship):
 *  - products.categoryId, isPackage false  -> 'products'
 *  - products.categoryId, isPackage true   -> 'packages'
 *  - services.categoryId (one resource: service, venue and catering kinds) -> 'services'
 *  - users.serviceCategoryId and users.preferences.favoriteCategoryIds[]   -> 'accounts'
 *  - companies.serviceCategoryId and companies.specializationCategoryIds[] -> 'companies'
 *  - categories.parentId -> 'childCategories'
 */

export type CategoryDependencyType = 'products' | 'packages' | 'services' | 'accounts' | 'companies' | 'childCategories';

export interface CategoryDependency {
  type: CategoryDependencyType;
  /** How many records of this type reference the category. */
  count: number;
  /** The first few ids, so an admin can look one up without reading a full list. Never all of them. */
  sampleIds: string[];
}

/** Same shape core/ai/ai-availability.ts's checkAvailability() already uses: always both fields, reason empty when ok. */
export interface CategoryDependencyCheck {
  /** True only when every source below was actually read. `dependencies` is only meaningful then. */
  ok: boolean;
  /** Every dependency type found, empty when the category is unused. Ignore this array unless ok is true. */
  dependencies: CategoryDependency[];
  /** Which source(s) could not be read, in words for the admin. Empty when ok. */
  reason: string;
}

export type CategoryDeleteOutcome = 'deleted' | 'blocked-by-dependencies' | 'check-failed' | 'not-confirmed' | 'delete-failed';

export interface CategoryDeleteResult {
  outcome: CategoryDeleteOutcome;
  /** Populated only when outcome is 'blocked-by-dependencies'. */
  dependencies: CategoryDependency[];
  /** Populated only when outcome is 'check-failed' or 'delete-failed'. Empty otherwise. */
  reason: string;
}

// ---- Matchers: one per source, each a plain filter so it is trivial to unit-test with a tiny fixture. ----

export function productCategoryIds(categoryId: string, products: readonly { id: string; categoryId: string; isPackage?: boolean }[]): string[] {
  return products.filter((p) => !p.isPackage && p.categoryId === categoryId).map((p) => p.id);
}

export function packageCategoryIds(categoryId: string, packages: readonly { id: string; categoryId: string }[]): string[] {
  return packages.filter((p) => p.categoryId === categoryId).map((p) => p.id);
}

export function serviceCategoryIds(categoryId: string, services: readonly { id: string; categoryId: string }[]): string[] {
  return services.filter((s) => s.categoryId === categoryId).map((s) => s.id);
}

export function accountCategoryIds(categoryId: string, users: readonly { id: string; serviceCategoryId?: string | null; preferences?: { favoriteCategoryIds?: string[] } }[]): string[] {
  return users.filter((u) => u.serviceCategoryId === categoryId || (u.preferences?.favoriteCategoryIds ?? []).includes(categoryId)).map((u) => u.id);
}

export function companyCategoryIds(categoryId: string, companies: readonly { id: string; serviceCategoryId?: string | null; specializationCategoryIds?: string[] }[]): string[] {
  return companies.filter((c) => c.serviceCategoryId === categoryId || (c.specializationCategoryIds ?? []).includes(categoryId)).map((c) => c.id);
}

export function childCategoryIds(categoryId: string, categories: readonly { id: string; parentId: string | null }[]): string[] {
  return categories.filter((c) => c.parentId === categoryId).map((c) => c.id);
}

/** One source read, by category.service.ts, with its own PromiseSettledResult so one rejection never hides another source. */
export interface DependencySourceResult {
  type: CategoryDependencyType;
  result: PromiseSettledResult<string[]>;
}

/** Pure: turns the six source reads (already settled) into one CategoryDependencyCheck. Never assumes a rejected source found nothing. */
export function toDependencyCheck(sources: readonly DependencySourceResult[]): CategoryDependencyCheck {
  const failedTypes = sources.filter((s) => s.result.status === 'rejected').map((s) => s.type);
  if (failedTypes.length) {
    return { ok: false, dependencies: [], reason: `Could not verify: ${failedTypes.join(', ')}. Dependencies cannot be confirmed clear, so deletion is blocked.` };
  }
  const dependencies: CategoryDependency[] = sources
    .map((s) => ({ type: s.type, ids: (s.result as PromiseFulfilledResult<string[]>).value }))
    .filter((d) => d.ids.length > 0)
    .map((d) => ({ type: d.type, count: d.ids.length, sampleIds: d.ids.slice(0, 5) }));
  return { ok: true, dependencies, reason: '' };
}
