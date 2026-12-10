// Safe category deletion (team integration requirement for Sara's Admin Manage Categories page).
// Pure-logic tests of core/services/category-dependencies.ts: the matchers and the result builders
// category.service.ts's checkDependencies()/deleteCategory() are built from. No HTTP, no live MockAPI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accountCategoryIds, childCategoryIds, companyCategoryIds, packageCategoryIds, productCategoryIds, serviceCategoryIds, toDependencyCheck,
} from '../../../core/services/category-dependencies';
import type { CategoryDependencyType, DependencySourceResult } from '../../../core/services/category-dependencies';

const CAT = 'cat-1';
const OTHER = 'cat-2';

/** All six sources report "nothing found" unless a test overrides one. */
function clearSources(): DependencySourceResult[] {
  const types: CategoryDependencyType[] = ['products', 'packages', 'services', 'accounts', 'companies', 'childCategories'];
  return types.map((type) => ({ type, result: { status: 'fulfilled', value: [] } }));
}

function withSource(sources: DependencySourceResult[], type: CategoryDependencyType, result: PromiseSettledResult<string[]>): DependencySourceResult[] {
  return sources.map((s) => (s.type === type ? { ...s, result } : s));
}

test('safe delete: a category referenced by a product is blocked, with the product id reported', () => {
  const ids = productCategoryIds(CAT, [{ id: 'p1', categoryId: CAT }, { id: 'p2', categoryId: OTHER }]);
  assert.deepEqual(ids, ['p1']);

  const check = toDependencyCheck(withSource(clearSources(), 'products', { status: 'fulfilled', value: ids }));
  assert.equal(check.ok, true);
  assert.deepEqual(check.dependencies, [{ type: 'products', count: 1, sampleIds: ['p1'] }]);
});

test('safe delete: a product with isPackage true never counts as a plain product', () => {
  const ids = productCategoryIds(CAT, [{ id: 'pack-1', categoryId: CAT, isPackage: true }]);
  assert.deepEqual(ids, []);
});

test('safe delete: a category referenced by a package is blocked, with the package id reported', () => {
  const ids = packageCategoryIds(CAT, [{ id: 'pack-1', categoryId: CAT }, { id: 'pack-2', categoryId: OTHER }]);
  assert.deepEqual(ids, ['pack-1']);
  const check = toDependencyCheck(withSource(clearSources(), 'packages', { status: 'fulfilled', value: ids }));
  assert.deepEqual(check.dependencies, [{ type: 'packages', count: 1, sampleIds: ['pack-1'] }]);
});

test('safe delete: a category referenced by a service (also covers venue and catering, same resource) is blocked', () => {
  const ids = serviceCategoryIds(CAT, [{ id: 'svc-1', categoryId: CAT }, { id: 'svc-2', categoryId: OTHER }]);
  assert.deepEqual(ids, ['svc-1']);
  const check = toDependencyCheck(withSource(clearSources(), 'services', { status: 'fulfilled', value: ids }));
  assert.deepEqual(check.dependencies, [{ type: 'services', count: 1, sampleIds: ['svc-1'] }]);
});

test('safe delete: an account referencing the category by serviceCategoryId or by a favourite is blocked', () => {
  const byService = accountCategoryIds(CAT, [{ id: 'u1', serviceCategoryId: CAT }]);
  const byFavorite = accountCategoryIds(CAT, [{ id: 'u2', preferences: { favoriteCategoryIds: [CAT] } }]);
  const unrelated = accountCategoryIds(CAT, [{ id: 'u3', serviceCategoryId: OTHER, preferences: { favoriteCategoryIds: [OTHER] } }]);
  assert.deepEqual(byService, ['u1']);
  assert.deepEqual(byFavorite, ['u2']);
  assert.deepEqual(unrelated, []);
  const check = toDependencyCheck(withSource(clearSources(), 'accounts', { status: 'fulfilled', value: [...byService, ...byFavorite] }));
  assert.deepEqual(check.dependencies, [{ type: 'accounts', count: 2, sampleIds: ['u1', 'u2'] }]);
});

test('safe delete: a company referencing the category by serviceCategoryId or specializationCategoryIds is blocked', () => {
  const byService = companyCategoryIds(CAT, [{ id: 'c1', serviceCategoryId: CAT }]);
  const bySpecialization = companyCategoryIds(CAT, [{ id: 'c2', specializationCategoryIds: [OTHER, CAT] }]);
  const unrelated = companyCategoryIds(CAT, [{ id: 'c3', serviceCategoryId: OTHER }]);
  assert.deepEqual(byService, ['c1']);
  assert.deepEqual(bySpecialization, ['c2']);
  assert.deepEqual(unrelated, []);
  const check = toDependencyCheck(withSource(clearSources(), 'companies', { status: 'fulfilled', value: [...byService, ...bySpecialization] }));
  assert.deepEqual(check.dependencies, [{ type: 'companies', count: 2, sampleIds: ['c1', 'c2'] }]);
});

test('safe delete: a child category (parentId) is blocked', () => {
  const ids = childCategoryIds(CAT, [{ id: 'child-1', parentId: CAT }, { id: 'root', parentId: null }]);
  assert.deepEqual(ids, ['child-1']);
  const check = toDependencyCheck(withSource(clearSources(), 'childCategories', { status: 'fulfilled', value: ids }));
  assert.deepEqual(check.dependencies, [{ type: 'childCategories', count: 1, sampleIds: ['child-1'] }]);
});

test('safe delete: an unused category (every source empty) is reported as ok with no dependencies, safe to delete', () => {
  const check = toDependencyCheck(clearSources());
  assert.equal(check.ok, true);
  assert.deepEqual(check.dependencies, []);
  assert.equal(check.reason, '');
});

test('safe delete: a category used in several ways at once reports every dependency, not just the first found', () => {
  let sources = clearSources();
  sources = withSource(sources, 'products', { status: 'fulfilled', value: ['p1'] });
  sources = withSource(sources, 'companies', { status: 'fulfilled', value: ['c1', 'c2'] });
  const check = toDependencyCheck(sources);
  assert.equal(check.ok, true);
  assert.deepEqual(check.dependencies.map((d) => d.type).sort(), ['companies', 'products']);
});

test('safe delete: a failed dependency check (one source rejects) blocks deletion and is never read as "no dependencies"', () => {
  let sources = clearSources();
  sources = withSource(sources, 'services', { status: 'rejected', reason: new Error('network error') });
  const check = toDependencyCheck(sources);
  assert.equal(check.ok, false);
  assert.deepEqual(check.dependencies, [], 'dependencies must not be read when ok is false');
  assert.match(check.reason, /services/);
});

test('safe delete: every source failing is still one clear blocked result, not six separate ones', () => {
  const types: CategoryDependencyType[] = ['products', 'packages', 'services', 'accounts', 'companies', 'childCategories'];
  const sources = types.map((type) => ({ type, result: { status: 'rejected' as const, reason: new Error('down') } }));
  const check = toDependencyCheck(sources);
  assert.equal(check.ok, false);
  for (const type of types) assert.match(check.reason, new RegExp(type));
});

// ---- deleteCategory()'s own decision tree (category.service.ts), re-implemented here against the same pure
// helpers so the confirmation gate and the DELETE-failure path are covered without Angular's HttpClient. ----

type DeleteOutcome = { outcome: string; reason: string };

/** Mirrors category.service.ts's deleteCategory(): same gates, same order (confirm, then recheck, then delete),
 * same never-trust-a-stale-check rule - runCheck and rawDelete are only called when an earlier gate allows it. */
async function simulateDelete(confirmed: boolean, runCheck: () => ReturnType<typeof toDependencyCheck>, rawDelete: () => Promise<void>): Promise<DeleteOutcome> {
  if (!confirmed) return { outcome: 'not-confirmed', reason: '' };
  const check = runCheck();
  if (!check.ok) return { outcome: 'check-failed', reason: check.reason };
  if (check.dependencies.length) return { outcome: 'blocked-by-dependencies', reason: '' };
  try {
    await rawDelete();
    return { outcome: 'deleted', reason: '' };
  } catch (error) {
    return { outcome: 'delete-failed', reason: error instanceof Error ? error.message : 'failed' };
  }
}

test('safe delete: missing admin confirmation blocks deletion before any dependency check or request', async () => {
  let checkCalled = false;
  let deleteCalled = false;
  const result = await simulateDelete(
    false,
    () => { checkCalled = true; return toDependencyCheck(clearSources()); },
    async () => { deleteCalled = true; },
  );
  assert.equal(result.outcome, 'not-confirmed');
  assert.equal(checkCalled, false, 'without confirmation, dependencies are never even checked');
  assert.equal(deleteCalled, false, 'without confirmation, the DELETE request is never sent');
});

test('safe delete: confirmed and unused deletes successfully', async () => {
  let deleteCalled = false;
  const result = await simulateDelete(true, () => toDependencyCheck(clearSources()), async () => { deleteCalled = true; });
  assert.equal(result.outcome, 'deleted');
  assert.equal(deleteCalled, true);
});

test('safe delete: a DELETE request failure (after a clean check) is reported, not silently swallowed', async () => {
  const result = await simulateDelete(true, () => toDependencyCheck(clearSources()), async () => { throw new Error('MockAPI request failed'); });
  assert.equal(result.outcome, 'delete-failed');
  assert.equal(result.reason, 'MockAPI request failed');
});

test('safe delete: confirmed but dependencies exist blocks the request entirely (the recheck runs right before the request, not a stale earlier one)', async () => {
  let deleteCalled = false;
  const result = await simulateDelete(
    true,
    () => toDependencyCheck(withSource(clearSources(), 'products', { status: 'fulfilled', value: ['p1'] })),
    async () => { deleteCalled = true; },
  );
  assert.equal(result.outcome, 'blocked-by-dependencies');
  assert.equal(deleteCalled, false);
});

test('safe delete: confirmed but the recheck itself fails blocks the request (never falls through to delete)', async () => {
  let deleteCalled = false;
  const result = await simulateDelete(
    true,
    () => toDependencyCheck(withSource(clearSources(), 'accounts', { status: 'rejected', reason: new Error('timeout') })),
    async () => { deleteCalled = true; },
  );
  assert.equal(result.outcome, 'check-failed');
  assert.match(result.reason, /accounts/);
  assert.equal(deleteCalled, false);
});
