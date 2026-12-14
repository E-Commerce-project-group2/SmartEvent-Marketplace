// Delivery category isolation, Phase 1 (approved plan): the service-provider sidebar and the four delivery routes
// now distinguish a Delivery-category provider from every other service-provider category, and an equipment
// company's own "Hire delivery" route is untouched. Pure-logic tests, no Angular DI, no live MockAPI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINKS, sidebarLinkVisible } from '../../../layouts/sidebar/sidebar-links';
import type { SidebarLink } from '../../../layouts/sidebar/sidebar-links';

// ---- sidebarLinkVisible: the predicate itself, isolated from Angular/signals/effects. ----

test('sidebar: a deliveryOnly link shows only once confirmed Delivery, never while unresolved or confirmed otherwise', () => {
  const link: SidebarLink = { label: 'Deliveries', path: '/x', deliveryOnly: true };
  assert.equal(sidebarLinkVisible(link, true), true);
  assert.equal(sidebarLinkVisible(link, false), false);
  assert.equal(sidebarLinkVisible(link, null), false, 'unresolved category: fail-safe hidden, same direction as categoryGuard');
});

test('sidebar: a hiddenFromDelivery link (Hire delivery) shows for every other category and while unresolved, hidden only once confirmed Delivery', () => {
  const link: SidebarLink = { label: 'Hire delivery', path: '/x', hiddenFromDelivery: true };
  assert.equal(sidebarLinkVisible(link, false), true);
  assert.equal(sidebarLinkVisible(link, null), true);
  assert.equal(sidebarLinkVisible(link, true), false);
});

test('sidebar: a plain link (neither flag) always shows, regardless of category', () => {
  const link: SidebarLink = { label: 'Services', path: '/x' };
  for (const state of [true, false, null] as const) assert.equal(sidebarLinkVisible(link, state), true);
});

// ---- The real service-provider link list: every delivery-related label carries the flag the approved plan asked for. ----

function serviceProviderLinks(): SidebarLink[] {
  const section = LINKS.service_provider;
  assert.ok(section, 'service_provider section exists');
  return section!.links;
}

// 2026-12-11: Trips and fleet (the separate Schedule/calendar page) was removed - its vehicle assignment
// folded back into Deliveries on main. Deliveries and Delivery contracts stay deliveryOnly.
test('sidebar config: Deliveries and Delivery contracts are deliveryOnly', () => {
  const links = serviceProviderLinks();
  for (const label of ['Deliveries', 'Delivery contracts']) {
    const link = links.find((l) => l.label === label);
    assert.ok(link, `${label} exists`);
    assert.equal(link!.deliveryOnly, true, `${label} is deliveryOnly`);
    assert.ok(!link!.hiddenFromDelivery, `${label} is not also hiddenFromDelivery`);
  }
});

test('sidebar config: Hire delivery is hiddenFromDelivery, not deliveryOnly', () => {
  const link = serviceProviderLinks().find((l) => l.label === 'Hire delivery');
  assert.ok(link);
  assert.equal(link!.hiddenFromDelivery, true);
  assert.ok(!link!.deliveryOnly);
});

test('sidebar config: Provider dashboard and Reports are shared by every service provider (no flag at all)', () => {
  const shared = serviceProviderLinks().filter((l) => ['Provider dashboard', 'Reports'].includes(l.label));
  assert.equal(shared.length, 2);
  for (const link of shared) {
    assert.ok(!link.deliveryOnly && !link.hiddenFromDelivery, `${link.label} carries no delivery flag`);
  }
});

test('sidebar config: Services, Bookings, Calendar and Quote requests are hidden for delivery providers (unrelated to the delivery workflow)', () => {
  const unrelatedToDelivery = serviceProviderLinks().filter((l) => ['Services', 'Bookings', 'Calendar', 'Quote requests'].includes(l.label));
  assert.equal(unrelatedToDelivery.length, 4);
  for (const link of unrelatedToDelivery) {
    assert.ok(link.hiddenFromDelivery && !link.deliveryOnly, `${link.label} is hiddenFromDelivery`);
  }
});

test('sidebar config: a Delivery-category provider sees exactly Deliveries and Delivery contracts among the three, never Hire delivery', () => {
  const visible = serviceProviderLinks().filter((l) => sidebarLinkVisible(l, true)).map((l) => l.label);
  assert.deepEqual(visible.filter((l) => ['Deliveries', 'Delivery contracts', 'Hire delivery'].includes(l)).sort(),
    ['Deliveries', 'Delivery contracts']);
});

test('sidebar config: a non-Delivery provider sees exactly Hire delivery among the three, never the other two', () => {
  const visible = serviceProviderLinks().filter((l) => sidebarLinkVisible(l, false)).map((l) => l.label);
  assert.deepEqual(visible.filter((l) => ['Deliveries', 'Delivery contracts', 'Hire delivery'].includes(l)), ['Hire delivery']);
});

test('sidebar config: the equipment company section is untouched - its own "Delivery" link carries no category flag (that route is not guarded here)', () => {
  const section = LINKS.company;
  assert.ok(section);
  const link = section!.links.find((l) => l.label === 'Delivery');
  assert.ok(link);
  assert.equal(link!.path, '/dashboard/company/delivery');
  assert.ok(!link!.deliveryOnly && !link!.hiddenFromDelivery);
});
