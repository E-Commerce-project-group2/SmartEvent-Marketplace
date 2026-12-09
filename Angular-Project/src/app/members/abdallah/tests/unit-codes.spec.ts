import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUnitOf, labelsHtml, lookupUnit, MAX_TRACKED_UNITS, parseQrText, qrText, trackingError, unitCode, unitCodes } from '../../../core/services/unit-codes';
import { formatBits, MAX_QR_CHARACTERS, qrMatrix, qrPath, qrSvg, reedSolomon } from '../../../core/services/qr-code';
import { buildRecord, emptyDraft, validateDraft } from '../../../core/services/product-record';
import { chair } from './fixtures';

const tracking = { prefix: 'CH', first: 1, count: 20 };

test('INV-05: codes are derived from the range, nothing per unit is stored', () => {
  assert.equal(unitCode(tracking, 6), 'CH-0007');
  assert.equal(unitCodes(tracking).length, 20);
  assert.deepEqual(unitCodes(tracking).slice(0, 2), ['CH-0001', 'CH-0002']);
  assert.deepEqual(unitCodes(null), []);
  assert.equal(isUnitOf(tracking, 'CH-0020'), true);
  assert.equal(isUnitOf(tracking, 'CH-0021'), false);
});

test('INV-05: the range rules', () => {
  assert.equal(trackingError(null, 5), '');
  assert.equal(trackingError(tracking, 20), '');
  assert.match(trackingError({ ...tracking, prefix: 'c' }, 20), /prefix/);
  assert.match(trackingError({ ...tracking, prefix: 'TOOLONG1' }, 20), /prefix/);
  assert.match(trackingError({ ...tracking, count: 0 }, 20), /at least 1/);
  assert.match(trackingError({ ...tracking, count: 21 }, 20), /own 20/);
  assert.match(trackingError({ ...tracking, count: MAX_TRACKED_UNITS + 1 }, 9999), /at most/);
  assert.match(trackingError({ ...tracking, first: 0 }, 20), /start at 1/);
});

test('INV-05: QR text carries ids and a code only, and reads back', () => {
  const text = qrText({ id: '12', companyId: '1' }, 'CH-0007');
  assert.equal(text, 'SE-1-12-CH-0007');
  assert.deepEqual(parseQrText(` ${text} `), { companyId: '1', productId: '12', code: 'CH-0007' });
  for (const bad of ['', 'hello', 'SE-1-12', 'SE-1-12-ch-0007', 'https://example.com']) assert.equal(parseQrText(bad), null, bad);
});

test('INV-05: lookup tells which unit it is, and refuses other companies and strangers', () => {
  const p = chair({ tracking } as never);
  const products = [p];
  const out = lookupUnit('SE-1-1-CH-0007', '1', products, [{ id: 'r9', productId: '1', status: 'delivered', unitCodes: ['CH-0007'] }]);
  assert.deepEqual(out, { kind: 'unit', productId: '1', productName: 'Banquet Chair', code: 'CH-0007', number: 7, of: 20, activeRentalId: 'r9' });
  assert.equal((lookupUnit('SE-1-1-CH-0007', '1', products, []) as { activeRentalId: string | null }).activeRentalId, null);
  assert.equal((lookupUnit('SE-1-1-CH-0007', '1', products, [{ id: 'r1', productId: '1', status: 'returned', unitCodes: ['CH-0007'] }]) as { activeRentalId: string | null }).activeRentalId, null, 'a returned rental no longer holds the unit');
  assert.equal(lookupUnit('SE-2-1-CH-0007', '1', products, []).kind, 'other-company');
  assert.equal(lookupUnit('SE-1-99-CH-0007', '1', products, []).kind, 'unknown-product');
  assert.equal(lookupUnit('SE-1-1-CH-0099', '1', products, []).kind, 'not-a-unit');
  assert.equal(lookupUnit('nonsense', '1', products, []).kind, 'invalid');
});

test('INV-05: the printable page escapes names and holds one label per unit', () => {
  const html = labelsHtml({ id: '1', companyId: '1', name: '<b>"Chair"</b> & co', tracking: { prefix: 'CH', first: 1, count: 3 } }, (t) => `<svg data-t="${t}"></svg>`);
  assert.equal((html.match(/<figure>/g) ?? []).length, 3);
  assert.ok(!html.includes('<b>'), 'the name is escaped');
  assert.ok(html.includes('&lt;b&gt;&quot;Chair&quot;&lt;/b&gt; &amp; co'));
  assert.ok(!/<script/i.test(html));
});

test('INV-05: the product form validates and saves the range', () => {
  const draft = { ...emptyDraft(), name: 'Gold chair', description: 'Gold banquet chair for events', categoryId: '8', offerType: 'sale' as const, salePrice: 30, stockForSale: 5, trackingPrefix: 'gc', trackingCount: 5 };
  assert.deepEqual(validateDraft(draft), {});
  assert.deepEqual((buildRecord(draft, '1') as { tracking: unknown }).tracking, { prefix: 'GC', first: 1, count: 5 });
  assert.match(validateDraft({ ...draft, trackingCount: 6 })['tracking'], /own 5/);
  assert.match(validateDraft({ ...draft, trackingCount: null })['tracking'], /how many/);
  assert.equal((buildRecord({ ...draft, trackingPrefix: '', trackingCount: null }, '1') as { tracking: unknown }).tracking, null);
});

// ---- the QR encoder ----
test('QR: Reed-Solomon matches the standard worked example (1-M)', () => {
  const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepEqual(reedSolomon(data, 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('QR: format bits for level M match the standard table', () => {
  assert.equal(formatBits(0), 0b101010000010010);
  assert.equal(formatBits(1), 0b101000100100101);
  assert.equal(formatBits(4), 0b100010111111001);
  assert.equal(formatBits(5), 0b100000011001110);
  assert.equal(formatBits(6), 0b100111110010111);
  assert.equal(formatBits(7), 0b100101010100000);
});

test('QR: sizes, finder patterns and limits', () => {
  const small = qrMatrix('SE-1-12-CH-0007')!;
  assert.equal(small.length, 25, 'version 2 for 15 characters');
  for (const [r, c] of [[0, 0], [0, small.length - 7], [small.length - 7, 0]]) {
    assert.ok(small[r][c] && small[r][c + 6] && small[r + 6][c] && small[r + 6][c + 6] && !small[r + 1][c + 1] && small[r + 3][c + 3], 'finder pattern');
  }
  assert.equal(small[small.length - 8][8], true, 'the dark module');
  assert.equal(qrMatrix('x'.repeat(14))!.length, 21);
  assert.equal(qrMatrix('x'.repeat(62))!.length, 33);
  assert.equal(qrMatrix('x'.repeat(MAX_QR_CHARACTERS + 1)), null);
  assert.equal(qrMatrix(''), null);
  assert.deepEqual(qrMatrix('same text'), qrMatrix('same text'), 'deterministic');
});

test('QR: svg and path outputs are well formed', () => {
  const svg = qrSvg('SE-1-12-CH-0007', 100)!;
  assert.match(svg, /^<svg [^>]*viewBox="0 0 33 33"/);
  assert.ok(!/<script|onload/i.test(svg));
  const path = qrPath('SE-1-12-CH-0007')!;
  assert.equal(path.size, 33);
  assert.match(path.d, /^M\d+ \d+h1v1h-1z/);
  assert.equal(qrSvg('x'.repeat(100)), null);
});

import { freeUnitCodes } from '../../../core/services/unit-codes';
import { day } from './fixtures';

const todayStr = day(0);
const held = (id: string, startOffset: number, endOffset: number, quantity: number, codes: string[] | undefined, status = 'approved') =>
  ({ id, productId: '1', status, quantity, unitCodes: codes, period: { startDate: day(startOffset), endDate: day(endOffset) } });

test('INV-05: free codes skip the units that overlapping holding rentals recorded, and ignore other periods and statuses', () => {
  const rentals = [
    held('r1', 3, 6, 2, ['CH-0001', 'CH-0002']),
    held('r2', 3, 6, 1, ['CH-0003'], 'cancelled'),      // holds nothing
    held('r3', 10, 12, 1, ['CH-0004']),                 // another period
    held('r4', 4, 5, 1, undefined),                     // out, but no code recorded
  ];
  const offer = freeUnitCodes({ prefix: 'CH', first: 1, count: 5 }, rentals as never, '1', day(4), day(7), 2, todayStr);
  assert.deepEqual(offer.codes, ['CH-0003', 'CH-0004']);
  assert.equal(offer.shortBy, 0);
  assert.equal(offer.untracked, 1, 'one unit is out without a recorded code');
  const later = freeUnitCodes({ prefix: 'CH', first: 1, count: 5 }, rentals as never, '1', day(10), day(12), 5, todayStr);
  assert.deepEqual(later.codes, ['CH-0001', 'CH-0002', 'CH-0003', 'CH-0005'], 'CH-0004 is out then');
  assert.equal(later.shortBy, 1);
});

test('INV-05: a product with no tracking offers no codes, a bad quantity offers none, and back-to-back rentals share a code', () => {
  assert.deepEqual(freeUnitCodes(null, [], '1', day(1), day(2), 2, todayStr), { codes: [], shortBy: 2, untracked: 0 });
  assert.deepEqual(freeUnitCodes({ prefix: 'CH', first: 1, count: 2 }, [], '1', day(1), day(2), 0, todayStr).codes, []);
  const back = [held('r1', 1, 3, 1, ['CH-0001'])];
  assert.deepEqual(freeUnitCodes({ prefix: 'CH', first: 1, count: 1 }, back as never, '1', day(3), day(5), 1, todayStr).codes, ['CH-0001']);
});
