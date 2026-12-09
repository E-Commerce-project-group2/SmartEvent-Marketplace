import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeServiceCategoryDetails, serviceCategoryForm, serviceTypeForCategory, validateServiceCategoryDetails } from './service-category-forms';

test('maps the eight provider category slugs to the documented service categories', () => {
  const slugs = [
    'venue-space', 'food-catering', 'event-planning-organization', 'decoration-design',
    'photography-media', 'sound-lighting-technical-setup', 'transport-delivery-setup', 'delivery-order-logistics',
  ];
  assert.deepEqual(slugs.map((slug) => serviceCategoryForm(slug).key), [
    'venue', 'catering', 'planning', 'decoration', 'photography', 'technical', 'event-transport', 'delivery',
  ]);
});

test('requires provider verified fields before saving each specialized service category', () => {
  const form = serviceCategoryForm('photography-media');
  assert.ok(form.fields.some((field) => field.key === 'deliverables' && field.required));
  assert.ok(form.fields.some((field) => field.key === 'coverageHours' && field.required));
  assert.equal(serviceTypeForCategory('venue'), 'venue');
  assert.equal(serviceTypeForCategory('catering'), 'catering');
  assert.equal(serviceTypeForCategory('service'), 'service');
});

test('requires the category-specific verified facts and normalizes list values', () => {
  const form = serviceCategoryForm('sound-lighting-technical-setup');
  assert.match(validateServiceCategoryDetails(form, {}), /provider-verified/);
  const values = { equipmentList: 'Speakers, Mixer\nMicrophones', technicianCount: 2, powerRequirements: 'Verified 32A supply' };
  assert.equal(validateServiceCategoryDetails(form, values), '');
  assert.deepEqual(normalizeServiceCategoryDetails(form, values), {
    equipmentList: ['Speakers', 'Mixer', 'Microphones'],
    technicianCount: 2,
    powerRequirements: 'Verified 32A supply',
  });
});

test('does not allow a photography offer until usage rights and consent are confirmed', () => {
  const form = serviceCategoryForm('photography-media');
  const values = { deliverables: ['Edited photos'], coverageHours: 4, crewSize: 2, usageRightsConfirmed: false };
  assert.match(validateServiceCategoryDetails(form, values), /Confirm/);
  assert.equal(validateServiceCategoryDetails(form, { ...values, usageRightsConfirmed: true }), '');
});
