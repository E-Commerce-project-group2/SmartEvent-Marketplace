import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toggleHidden, visibleGallery } from './gallery-moderation';

const c = { gallery: ['a', 'b', 'c'], hiddenGallery: ['b', 'gone'] };

test('the public gallery drops hidden images and keeps the owner order', () => {
  assert.deepEqual(visibleGallery(c), ['a', 'c']);
  assert.deepEqual(visibleGallery({ gallery: ['a'] }), ['a']);
});

test('hide, restore, ignore images not in the gallery, drop stale entries', () => {
  assert.deepEqual(toggleHidden(c, 'a'), ['b', 'a']);
  assert.deepEqual(toggleHidden(c, 'b'), []);
  assert.deepEqual(toggleHidden(c, 'zzz'), ['b']);
});
