import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DELIVERY_CATEGORY_SLUG, EVENT_TRANSPORT_CATEGORY_SLUG, PROVIDER_CATEGORY_COUNT, deliveryCategory, hasAllProviderCategories,
  isDeliveryCategory, providerCategories, serviceCategories, type CategoryRow,
} from '../../../core/services/provider-categories';

const row = (id: number, kind: string, slug: string, sortOrder: number, isActive = true): CategoryRow => ({ id: String(id), kind, slug, sortOrder, isActive });
const live: CategoryRow[] = [
  row(1, 'service', 'venue-space-booking', 1), row(2, 'service', 'food-catering', 2), row(3, 'service', 'event-planning', 3),
  row(4, 'service', 'decoration-design', 4), row(5, 'service', 'photography-media', 5), row(6, 'service', 'sound-lighting-technical', 6),
  row(7, 'service', EVENT_TRANSPORT_CATEGORY_SLUG, 7),
  row(8, 'product', 'furniture-venue-setup-equipment', 1), row(9, 'product', 'sound-lighting-equipment', 2),
];
const delivery = row(15, 'delivery', DELIVERY_CATEGORY_SLUG, 8);

test('provider categories: the live catalog has the seven service categories and no delivery yet', () => {
  assert.equal(providerCategories(live).length, 7);
  assert.equal(deliveryCategory(live), null);
  assert.equal(hasAllProviderCategories(live), false);
});

test('provider categories: adding the delivery category makes the eighth, in order, and keeps every existing id', () => {
  const all = providerCategories([...live, delivery]);
  assert.equal(all.length, PROVIDER_CATEGORY_COUNT);
  assert.deepEqual(all.map((c) => c.id), ['1', '2', '3', '4', '5', '6', '7', '15']);
  assert.equal(hasAllProviderCategories([...live, delivery]), true);
  assert.equal(deliveryCategory([...live, delivery])?.slug, DELIVERY_CATEGORY_SLUG);
});

test('provider categories: product categories are never provider categories', () => {
  assert.ok(providerCategories([...live, delivery]).every((c) => c.kind !== 'product'));
});

test('provider categories: delivery stays out of the lists that bookable services use', () => {
  const services = serviceCategories([...live, delivery]);
  assert.equal(services.length, 7);
  assert.ok(services.every((c) => !isDeliveryCategory(c)));
});

test('provider categories: event transport (category 7) and delivery are two different categories', () => {
  const all = providerCategories([...live, delivery]);
  const transport = all.find((c) => c.slug === EVENT_TRANSPORT_CATEGORY_SLUG);
  assert.ok(transport && !isDeliveryCategory(transport));
  assert.notEqual(transport.id, deliveryCategory(all)?.id);
});

test('provider categories: a hidden category is not offered, and a hidden delivery category is not found', () => {
  const hidden = [...live.slice(0, 6), row(7, 'service', EVENT_TRANSPORT_CATEGORY_SLUG, 7, false), { ...delivery, isActive: false }];
  assert.equal(providerCategories(hidden).length, 6);
  assert.equal(deliveryCategory(hidden), null);
});

test('provider categories: the proposed sample row is a valid delivery category and nothing else in the sample file changed', () => {
  const file = JSON.parse(readFileSync('../docs/sample-data/categories.json', 'utf8')) as CategoryRow[];
  assert.equal(file.length, 15);
  assert.deepEqual(file.slice(0, 14).map((c) => c.id), Array.from({ length: 14 }, (_, i) => String(i + 1)));
  const added = file[14];
  assert.equal(added.id, '15');
  assert.equal(added.kind, 'service'); // Delivery stays a service category unless Tariq approves a separate kind
  assert.equal(isDeliveryCategory(added), true);
  assert.equal(added.slug, DELIVERY_CATEGORY_SLUG);
  assert.equal(providerCategories(file).length, PROVIDER_CATEGORY_COUNT);
});

import { DELIVERY_CATEGORY_SLUG as AUTH_DELIVERY_SLUG } from '../../../core/auth/authorization.models';

test('CAT-03: the slug my helper looks for is the one the auth, company and delivery code look for, and it finds the live row', () => {
  assert.equal(DELIVERY_CATEGORY_SLUG, AUTH_DELIVERY_SLUG, 'one slug everywhere');
  const file = JSON.parse(readFileSync('../docs/sample-data/categories.json', 'utf8')) as CategoryRow[];
  const found = deliveryCategory(file);
  assert.equal(found?.id, '15');
  assert.equal(found?.kind, 'service', 'Delivery stays a service category');
  // delivery-cycle.service.ts finds the row with providerCategories(...).find((c) => c.slug === 'delivery')
  assert.equal(providerCategories(file).find((c) => c.slug === 'delivery')?.id, '15');
  assert.equal(providerCategories(file).length, PROVIDER_CATEGORY_COUNT);
  assert.ok(isDeliveryCategory(found as CategoryRow));
});
