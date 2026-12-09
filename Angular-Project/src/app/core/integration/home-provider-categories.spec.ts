import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryOptions } from '../data/company-directory';
import { approvedProviderCategories } from '../../members/nada/home-provider-categories';
import { homeProviderCategories } from './home-provider-categories';

// The live `categories` rows as read on 2026-12-09 (ids and slugs), plus one product category that must be ignored.
const live = [
  ['1', 'venue-space-booking'], ['2', 'food-catering'], ['3', 'event-planning'], ['4', 'decoration-design'], ['5', 'photography-media'],
  ['6', 'sound-lighting-technical'], ['7', 'transport-delivery-setup'], ['15', 'delivery'],
].map(([id, slug]) => ({ id, slug, kind: 'service', isActive: true, name: slug })) as never[];
const product = { id: '8', slug: 'furniture-venue-setup-equipment', kind: 'product', isActive: true, name: 'x' } as never;

test('R-03: the eight real service categories reach the Home strip with their API ids and the existing directory routes', () => {
  const rows = approvedProviderCategories(homeProviderCategories(categoryOptions([...live, product])));
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((r) => r.id), ['1', '2', '3', '4', '5', '6', '7', '15']);
  for (const r of rows.slice(0, 7)) assert.deepEqual([r.route, r.queryParams], ['/companies', { category: r.id }]);
  assert.deepEqual([rows[7]!.route, rows[7]!.queryParams], ['/companies/delivery-partners', undefined]);
});

test('R-03: a missing or inactive category hides the strip instead of showing a broken link', () => {
  assert.deepEqual(homeProviderCategories(categoryOptions(live.slice(0, 7))), []);
  const inactive = live.map((r, i) => (i === 3 ? { ...(r as object), isActive: false } : r)) as never[];
  assert.deepEqual(homeProviderCategories(categoryOptions(inactive)), []);
});
