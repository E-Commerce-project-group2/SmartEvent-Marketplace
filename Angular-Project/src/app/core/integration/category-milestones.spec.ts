import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SERVICE_CATEGORY_SLUGS } from '../auth/authorization.models';
import { CATEGORY_MILESTONES, completeMilestone, milestonesFor, nextMilestone } from './category-milestones';

const NOW = new Date('2026-12-09T10:00:00Z');

test('MS-1: seven service categories have steps; delivery uses shipments instead', () => {
  for (const slug of SERVICE_CATEGORY_SLUGS) assert.equal(milestonesFor(slug).length > 0, slug !== 'delivery', slug);
  assert.deepEqual(milestonesFor('unknown'), []);
  for (const defs of Object.values(CATEGORY_MILESTONES)) assert.ok(defs!.every((d) => /^SP\d\d$/.test(d.dfd)));
});

test('MS-2: steps go in order, by the right party, only on confirmed bookings', () => {
  const b = { status: 'confirmed', milestones: [] };
  const one = completeMilestone(b, 'decoration-design', 'concept-shared', 'provider', 'P', 'Moodboard sent', NOW);
  assert.equal(one.length, 1);
  assert.equal(nextMilestone('decoration-design', one)?.code, 'concept-accepted');
  assert.throws(() => completeMilestone({ ...b, milestones: one }, 'decoration-design', 'concept-accepted', 'provider', 'P', ''), /customer records/);
  const two = completeMilestone({ ...b, milestones: one }, 'decoration-design', 'concept-accepted', 'customer', 'C', '', NOW);
  assert.equal(two[1].byUserId, 'C');
  assert.throws(() => completeMilestone({ ...b, milestones: two }, 'decoration-design', 'setup-done', 'provider', 'P', ''), /in order/);
  assert.throws(() => completeMilestone({ status: 'pending' }, 'food-catering', 'capacity-reserved', 'provider', 'P', ''), /confirmed booking/);
});

test('MS-3: steps that need a note refuse an empty one', () => {
  assert.throws(() => completeMilestone({ status: 'confirmed' }, 'photography-media', 'coverage-plan', 'provider', 'P', '  '), /short note/);
});
