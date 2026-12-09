import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildServicePackages, validateServicePackageDrafts } from './service-package-rules';

test('keeps valid packages, trims fields, and preserves IDs during edits', () => {
  const drafts = [{ id: 'keep-me', name: '  Silver  ', price: '250', includes: '  Setup,  Sound\nLighting ' }];
  assert.equal(validateServicePackageDrafts(drafts), '');
  assert.deepEqual(buildServicePackages(drafts, () => 'new-id'), [
    { id: 'keep-me', name: 'Silver', price: 250, includes: ['Setup', 'Sound', 'Lighting'] },
  ]);
});

test('ignores completely blank package rows but rejects incomplete named packages', () => {
  assert.equal(validateServicePackageDrafts([{ id: '', name: '', price: '', includes: '' }]), '');
  assert.match(validateServicePackageDrafts([{ id: '', name: 'Gold', price: '', includes: '' }]), /amount/);
  assert.match(validateServicePackageDrafts([{ id: '', name: '', price: '100', includes: '' }]), /name/);
  assert.match(validateServicePackageDrafts([{ id: '', name: 'Gold', price: '-1', includes: '' }]), /valid amount/);
});

test('assigns IDs to new packages without changing their declared price', () => {
  const result = buildServicePackages([{ id: '', name: 'Basic', price: 90, includes: 'Planning' }], () => 'generated-id');
  assert.deepEqual(result, [{ id: 'generated-id', name: 'Basic', price: 90, includes: ['Planning'] }]);
});
