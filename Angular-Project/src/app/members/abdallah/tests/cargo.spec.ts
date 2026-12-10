import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Product } from '../../../core/models/product.model';
import { cargoFor, cargoForLines, cargoGapText, isCargoComplete, MAX_SIDE_CM, MAX_WEIGHT_KG, unitCargo } from '../../../core/services/cargo';
import { buildRecord, toDraft, validateDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { chair } from './fixtures';

/** The chair with a weight: 45 wide, 48 long (depth), 92 high, 5 kg. */
const heavy = (changes: Partial<Product['specs']> = {}): Product => {
  const base = chair();
  return chair({ specs: { ...base.specs, weight: { value: 5, unit: 'kg' }, ...changes } });
};
const table = (): Product => chair({ id: '2', name: 'Table', specs: { brand: '', material: '', color: '', dimensions: { width: 180, depth: 75, height: 74, unit: 'cm' }, weight: { value: 25.5, unit: 'kg' } } });

// ---------- one unit ----------
test('unit cargo: weight and the three sizes of one unit; depth is the length', () => {
  const unit = unitCargo(heavy());
  assert.deepEqual([unit.weightKg, unit.lengthCm, unit.widthCm, unit.heightCm], [5, 48, 45, 92]);
  assert.equal(unit.volumeM3, 0.19872); // 48 x 45 x 92 cm = 198,720 cm3
  assert.deepEqual(unit.missing, []);
  assert.equal(unit.needsManualAssessment, false);
});

test('unit cargo: a product saved before PROD-11 (no weight) is incomplete, and nothing is invented for it', () => {
  const unit = unitCargo(chair());
  assert.equal(unit.weightKg, null);
  assert.deepEqual(unit.missing, ['weight']);
  assert.equal(unit.needsManualAssessment, true);
  assert.equal(isCargoComplete(chair()), false);
  assert.equal(cargoGapText(unit.missing), 'Missing: weight');
});

test('unit cargo: a size of 0 on any side counts as missing', () => {
  const unit = unitCargo(heavy({ dimensions: { width: 45, depth: 0, height: 0, unit: 'cm' } }));
  assert.deepEqual(unit.missing, ['length', 'height']);
  assert.equal(unit.volumeM3, null);
  assert.equal(cargoGapText(unit.missing), 'Missing: length, height');
});

test('unit cargo: a record with no specs at all does not crash', () => {
  const bare = { specs: undefined } as unknown as Pick<Product, 'specs'>;
  assert.deepEqual(unitCargo(bare).missing, ['weight', 'length', 'width', 'height']);
});

// ---------- one shipment ----------
test('shipment: totals are the quantity times one unit, per-unit figures stay separate', () => {
  const cargo = cargoFor(heavy(), 10);
  assert.equal(cargo.unit.weightKg, 5);
  assert.equal(cargo.totalWeightKg, 50);
  assert.equal(cargo.totalVolumeM3, 1.987); // 10 x 0.19872 m3, rounded once at the end
  assert.equal(cargo.heaviestPieceKg, 5);
  assert.equal(cargo.longestSideCm, 92);
  assert.equal(cargo.needsManualAssessment, false);
});

test('shipment: an incomplete product gives no totals and asks for a manual assessment', () => {
  const cargo = cargoFor(chair(), 4);
  assert.equal(cargo.totalWeightKg, null);
  assert.equal(cargo.totalVolumeM3, null);
  assert.equal(cargo.longestSideCm, null);
  assert.equal(cargo.needsManualAssessment, true);
  assert.equal(cargo.quantity, 4);
});

test('shipment: the quantity must be a whole number above 0', () => {
  for (const bad of [0, -1, 1.5, NaN, Infinity]) assert.throws(() => cargoFor(heavy(), bad), RangeError, String(bad));
  assert.equal(cargoFor(heavy(), 1).totalWeightKg, 5);
});

// ---------- an order or a rental ----------
test('order cargo: sums every line, keeps the heaviest piece and the longest side', () => {
  const result = cargoForLines([{ productId: '1', quantity: 10 }, { productId: '2', quantity: 2 }], [heavy(), table()]);
  assert.equal(result.pieces, 12);
  assert.equal(result.totalWeightKg, 101); // 10 x 5 + 2 x 25.5
  assert.equal(result.heaviestPieceKg, 25.5);
  assert.equal(result.longestSideCm, 180);
  assert.equal(result.needsManualAssessment, false);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.lines.map((line) => line.productId), ['1', '2']);
});

test('order cargo: one incomplete product makes every total null, and says which product and what is missing', () => {
  const result = cargoForLines([{ productId: '1', quantity: 10 }, { productId: '3', quantity: 1 }], [heavy(), chair({ id: '3', name: 'Lounge Sofa' })]);
  assert.equal(result.totalWeightKg, null);
  assert.equal(result.totalVolumeM3, null);
  assert.equal(result.needsManualAssessment, true);
  assert.deepEqual(result.problems, ['Lounge Sofa: Missing: weight.']);
  assert.equal(result.pieces, 11); // the pieces are still counted
});

test('order cargo: an unknown product, a bad quantity or no lines never guesses', () => {
  const unknown = cargoForLines([{ productId: '99', quantity: 1 }], [heavy()]);
  assert.equal(unknown.needsManualAssessment, true);
  assert.match(unknown.problems[0], /Product 99 was not found/);
  const bad = cargoForLines([{ productId: '1', quantity: 0 }], [heavy()]);
  assert.equal(bad.totalWeightKg, null);
  assert.match(bad.problems[0], /quantity must be a whole number above 0/);
  const none = cargoForLines([], [heavy()]);
  assert.equal(none.needsManualAssessment, true);
  assert.deepEqual(none.problems, ['There are no lines to ship.']);
});

test('order cargo: two lines of the same product are kept apart and added up', () => {
  const result = cargoForLines([{ productId: '1', quantity: 3 }, { productId: '1', quantity: 2 }], [heavy()]);
  assert.equal(result.lines.length, 2);
  assert.equal(result.totalWeightKg, 25);
  assert.equal(result.pieces, 5);
});

// ---------- the form ----------
// chair() is a legacy 'both' fixture; cargo (weight, size) is checked the same way whatever the offer type is,
// so these tests fix it to 'sale' and never touch it again, only to stay clear of the unrelated offerType error.
const valid = (changes: Partial<ProductDraft> = {}): ProductDraft => ({ ...toDraft(chair()), offerType: 'sale', ...changes });
const errorsOf = (changes: Partial<ProductDraft>) => Object.keys(validateDraft(valid(changes)));

test('form: weight and sizes are optional, so a product without them is still valid', () => {
  assert.deepEqual(validateDraft(valid({ weightKg: null, width: 0, depth: 0, height: 0 })), {});
  assert.equal(toDraft(chair()).weightKg, null);
});

test('form: a weight must be above 0, within the limit, with at most 3 decimals', () => {
  for (const bad of [0, -1, NaN, MAX_WEIGHT_KG + 1, 1.2345]) assert.deepEqual(errorsOf({ weightKg: bad }), ['weight'], String(bad));
  for (const good of [0.001, 5, 25.5, MAX_WEIGHT_KG]) assert.deepEqual(errorsOf({ weightKg: good }), [], String(good));
});

test('form: sizes are all entered or all empty, never negative and never above the limit', () => {
  assert.deepEqual(errorsOf({ width: 45, depth: 0, height: 92 }), ['size']);
  assert.deepEqual(errorsOf({ width: -1 }), ['size']);
  assert.deepEqual(errorsOf({ height: MAX_SIDE_CM + 1 }), ['size']);
  assert.deepEqual(errorsOf({ width: MAX_SIDE_CM, depth: 1, height: 1 }), []);
  assert.deepEqual(errorsOf({ width: null as unknown as number, depth: null as unknown as number, height: null as unknown as number }), []); // empty inputs
});

test('record: the weight is saved under specs.weight in kg, next to the existing dimensions, and shown in the details line', () => {
  const record = buildRecord(valid({ weightKg: 5 }), '1', chair());
  const specs = record['specs'] as Product['specs'];
  assert.deepEqual(specs.weight, { value: 5, unit: 'kg' });
  assert.deepEqual(specs.dimensions, { width: 45, depth: 48, height: 92, unit: 'cm' });
  assert.equal((record['specifications'] as { details: string }).details, 'steel; 45 × 48 × 92 cm; 5 kg');
});

test('record: no weight means no specs.weight, and empty size inputs are saved as 0 (not null)', () => {
  const record = buildRecord(valid({ weightKg: null, width: null as unknown as number }), '1', chair());
  const specs = record['specs'] as Product['specs'];
  assert.ok(!('weight' in specs));
  assert.equal(specs.dimensions.width, 0);
});

test('record: clearing the weight on an edit removes it, and a round trip keeps it', () => {
  const withWeight = heavy();
  const cleared = buildRecord({ ...toDraft(withWeight), weightKg: null }, '1', withWeight);
  assert.ok(!('weight' in (cleared['specs'] as object)));
  const kept = buildRecord(toDraft(withWeight), '1', withWeight);
  assert.deepEqual((kept['specs'] as Product['specs']).weight, { value: 5, unit: 'kg' });
});

// ---------- the live catalog ----------
test('live sample data: none of the 35 products has a weight, all are flagged for manual assessment, and nothing is invented', () => {
  const products = JSON.parse(readFileSync('../docs/sample-data/products.json', 'utf8')) as Product[];
  assert.equal(products.length, 35);
  assert.ok(products.every((product) => !product.specs.weight));
  assert.ok(products.every((product) => unitCargo(product).needsManualAssessment));
  const noSize = products.filter((product) => unitCargo(product).missing.some((gap) => gap !== 'weight'));
  assert.ok(noSize.length >= 1, 'at least the product with a 0 x 0 x 0 size');
  for (const product of products) assert.equal(cargoFor(product, 1).totalWeightKg, null);
});
