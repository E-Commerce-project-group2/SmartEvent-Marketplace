import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildServicePortfolio, validateServicePortfolio } from './service-portfolio-rules';

test('preserves portfolio IDs and labels concepts separately from completed work', () => {
  const drafts = [{ id: 'work-1', title: 'Garden reception', description: 'Lighting and flowers', imageUrl: 'https://example.com/work.jpg', altText: 'Garden reception setup', kind: 'completed_work' as const, permissionConfirmed: true }, { id: '', title: 'Future stage concept', description: '', imageUrl: 'https://example.com/concept.jpg', altText: 'AI concept for a stage', kind: 'concept' as const, permissionConfirmed: true }];
  assert.equal(validateServicePortfolio(drafts), '');
  assert.deepEqual(buildServicePortfolio(drafts, () => 'new-id'), [
    { ...drafts[0] },
    { ...drafts[1], id: 'new-id' },
  ]);
});

test('requires consent, alt text, and a safe HTTPS media URL before saving a portfolio item', () => {
  const invalid = { id: '', title: 'Work', description: '', imageUrl: 'http://example.com/work.jpg', altText: '', kind: 'completed_work' as const, permissionConfirmed: false };
  assert.match(validateServicePortfolio([invalid]), /HTTPS/);
  assert.match(validateServicePortfolio([{ ...invalid, imageUrl: 'https://example.com/work.jpg' }]), /permission/);
  assert.match(validateServicePortfolio([{ ...invalid, imageUrl: 'https://example.com/work.jpg', permissionConfirmed: true }]), /alt text/);
  assert.equal(validateServicePortfolio([{ id: '', title: '', description: '', imageUrl: '', altText: '', kind: 'completed_work', permissionConfirmed: false }]), '');
});
