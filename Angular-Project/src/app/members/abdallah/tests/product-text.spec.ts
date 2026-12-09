import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isArabicPage, pickText } from '../../../core/services/product-text';

test('text: an Arabic page shows the Arabic text when there is one, English otherwise', () => {
  assert.equal(pickText('Banquet Chair', 'كرسي ولائم', true), 'كرسي ولائم');
  assert.equal(pickText('Banquet Chair', '', true), 'Banquet Chair');
  assert.equal(pickText('Banquet Chair', '   ', true), 'Banquet Chair');
  assert.equal(pickText('Banquet Chair', undefined, true), 'Banquet Chair');
  assert.equal(pickText('Banquet Chair', null, true), 'Banquet Chair');
});

test('text: an English page always shows the English text', () => {
  assert.equal(pickText('Banquet Chair', 'كرسي ولائم', false), 'Banquet Chair');
});

test('text: without a document (tests, server) the page is not Arabic', () => {
  assert.equal(isArabicPage(), false);
});
