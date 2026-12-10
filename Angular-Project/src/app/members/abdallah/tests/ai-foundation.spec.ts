import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Health } from '../../../core/ai/models/ai.models';
import { AiError } from '../../../core/ai/models/ai.models';
import { PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import { toProduct } from '../../../core/ai/services/ai-catalog.service';
import { priceEvidence } from '../../../core/ai/utils/maths';
import { emptyDraft, toDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { availabilityFor, checkAvailability } from '../ai/ai-availability';
import { aiCategoryOf, publicProducts, toAiProduct, toAiReservations } from '../ai/ai-product-adapter';
import { readFileSync } from 'node:fs';
import type { Product } from '../../../core/models/product.model';
import { aiErrorMessage, applySuggestion, currentText, makeSuggestion, normalizeTags, SUGGESTION_FIELDS, SuggestionPanel } from '../ai/ai-suggestions';
import type { Suggestion } from '../ai/ai-suggestions';
import { chair, day, reservation } from './fixtures';

const healthy = (changes: Partial<Health> = {}): Health => ({ ollama: true, comfy: true, checkpoint: true, models: { agent: 'qwen3.5:9b', vision: 'qwen3-vl:4b-instruct', embedding: 'bge-m3:latest' }, ...changes });
const CATEGORY_IDS = ['8', '9', '10', '11', '12', '13', '14'];
const draft = (changes: Partial<ProductDraft> = {}): ProductDraft => ({ ...toDraft(chair()), ...changes });
const suggest = (field: Suggestion['field'], value: string | number, d = draft()) => makeSuggestion(d, field, value, 'test');

// ---------- availability ----------
test('availability: ready when the model the feature needs is installed', () => {
  for (const need of ['agent', 'vision', 'embedding', 'image'] as const) assert.deepEqual(availabilityFor(healthy(), need), { ok: true, reason: '' }, need);
});

test('availability: says exactly what is missing, and only for the feature that needs it', () => {
  assert.match(availabilityFor(healthy({ models: { agent: 'qwen3.5:9b', vision: null, embedding: 'bge-m3:latest' } }), 'vision').reason, /qwen3-vl:4b-instruct is not installed/);
  assert.equal(availabilityFor(healthy({ models: { agent: 'qwen3.5:9b', vision: null, embedding: 'bge-m3:latest' } }), 'agent').ok, true);
  assert.match(availabilityFor(healthy({ ollama: false }), 'agent').reason, /Ollama is not running/);
  assert.match(availabilityFor(healthy({ comfy: false }), 'image').reason, /ComfyUI is not running/);
  assert.match(availabilityFor(healthy({ checkpoint: false }), 'image').reason, /sd_xl_base_1\.0\.safetensors/);
  assert.equal(availabilityFor(healthy({ comfy: false }), 'embedding').ok, true); // ComfyUI is irrelevant to text and search
});

test('availability: a failing health check is "not available", never an exception', async () => {
  const down = await checkAvailability({ health: async () => { throw new Error('connection refused'); } }, 'agent');
  assert.equal(down.ok, false);
  assert.match(down.reason, /work without it/);
  assert.equal((await checkAvailability({ health: async () => healthy() }, 'vision')).ok, true);
});

// ---------- adapter ----------
test('adapter: the real product becomes the engine shape, with 0 or empty where there is no data', () => {
  const ai = toAiProduct(chair());
  assert.deepEqual([ai.id, ai.category, ai.salePrice, ai.rentPricePerDay, ai.rentPricePerWeek, ai.quantity, ai.rentQuantity], ['1', 'Chairs', 32, 2.5, 13.75, 10, 10]);
  const saleOnly = toAiProduct(chair({ rental: null, offerType: 'sale', stock: { forSale: 4, forRent: 0 } }));
  assert.deepEqual([saleOnly.rentPricePerDay, saleOnly.rentPricePerWeek, saleOnly.deposit, saleOnly.rentQuantity], [0, 0, 0, 0]);
  assert.equal(ai.image, '');
  assert.equal(ai.sustainability, '');
});

test('adapter: the engine own catalog adapter finds nothing in our products, which is why this adapter exists', () => {
  const viaEngine = toProduct(chair() as unknown as Record<string, unknown>);
  assert.equal(viaEngine.rentPricePerDay, 0); // it looks for rentPricePerDay, our field is rental.dailyPrice
  assert.equal(toAiProduct(chair()).rentPricePerDay, 2.5);
  assert.ok((PRODUCT_CATEGORIES as readonly string[]).includes(toAiProduct(chair()).category)); // category is one of the engine's own words, so its forms can match it
});

test('adapter: every one of the 35 real products gets an engine category word, and the words are the sensible ones', () => {
  const rows = JSON.parse(readFileSync('../docs/sample-data/products.json', 'utf8')) as Product[];
  assert.equal(rows.length, 35);
  const word = (name: string) => aiCategoryOf(rows.find((r) => r.name === name) as Product);
  for (const r of rows) assert.ok((PRODUCT_CATEGORIES as readonly string[]).includes(aiCategoryOf(r)), r.name);
  const expected: Record<string, string> = {
    'Banquet Chair': 'Chairs', 'Lounge Sofa Set': 'Chairs', 'Conference Table': 'Tables', 'Round Dining Table': 'Tables', 'Reception Desk': 'Tables',
    'Professional PA Speaker': 'Sound', 'Wireless Microphone Set': 'Sound', 'Digital Audio Mixer': 'Sound', 'LED Stage Spotlight': 'Lighting', 'Moving Head Light': 'Lighting',
    '4K Projector': 'Screens', 'LED Video Wall Panel': 'Screens', 'Modular Stage Platform': 'Stages', 'Exhibition Booth': 'Stages',
    'Wedding Arch': 'Decoration', 'Floral Backdrop': 'Decoration', 'Decorative Lighting Set': 'Decoration',
    'DSLR Camera Kit': 'Other', 'Photo Booth': 'Other', 'Outdoor Event Tent': 'Tents', 'Portable Power Generator': 'Other',
  };
  for (const [name, category] of Object.entries(expected)) assert.equal(word(name), category, name);
  assert.equal(aiCategoryOf({ categoryId: '99', name: 'Unknown thing', tags: [] }), 'Other', 'an id the map does not know');
  assert.equal(aiCategoryOf({ categoryId: '12', name: 'Garden tent with lights', tags: [] }), 'Tents', 'a tent is a tent in any category');
});

test('adapter: the forms compare the product with the model word, and now find it (room scanner, shopping list, peers)', () => {
  const catalog = [chair(), chair({ id: '2', name: 'Round Dining Table' })].map(toAiProduct);
  // the same comparison features/ai/forms/vision.ts and shopping.ts make: p.category === need.category
  assert.deepEqual(catalog.filter((p) => p.category === 'Chairs').map((p) => p.name), ['Banquet Chair']);
  assert.deepEqual(catalog.filter((p) => p.category === 'Tables').map((p) => p.name), ['Round Dining Table'], 'a table is not a chair');
});

test('adapter: only published, active products are comparable listings', () => {
  const list = [chair({ id: '1' }), chair({ id: '2', status: 'draft' }), chair({ id: '3', status: 'archived', isActive: false }), chair({ id: '4', status: 'suspended' }), chair({ id: '5', isActive: false })];
  assert.deepEqual(publicProducts(list).map((p) => p.id), ['1']);
});

test('adapter: rentals keep their real dates and statuses for the engine', () => {
  const [r] = toAiReservations([reservation(day(1), day(4), 3, 'approved', '7')]);
  assert.deepEqual(r, { productId: '7', quantity: 3, start: day(1), end: day(4), status: 'approved' });
});

test('adapter: the engine price maths works on real products through it', () => {
  const peers = [2, 2.5, 3, 3.5].map((price, i) => toAiProduct(chair({ id: String(10 + i), rental: { ...chair().rental!, dailyPrice: price } })));
  const mine = toAiProduct(chair({ id: '1' }));
  const evidence = priceEvidence(mine, [mine, ...peers], toAiReservations([]));
  assert.equal(evidence.comparables, 4);
  assert.equal(evidence.medianDaily, 2.75);
  assert.equal(evidence.suggestion, 2.75); // no rental history, so no adjustment
});

// ---------- suggestions ----------
test('suggestions: AI can suggest only the listed text, category, price and condition fields', () => {
  for (const banned of ['weightKg', 'width', 'depth', 'height', 'stockForSale', 'stockForRent', 'offerType', 'status', 'images', 'minDays', 'deposit']) {
    assert.ok(!(SUGGESTION_FIELDS as readonly string[]).includes(banned), banned);
  }
});

test('suggestions: using one changes a copy of the form, only that field, and leaves the original untouched', () => {
  const before = draft({ name: 'Banquet Chair' });
  const result = applySuggestion(before, suggest('name', 'Padded Banquet Chair'), CATEGORY_IDS);
  assert.equal(result.error, '');
  assert.equal(result.draft.name, 'Padded Banquet Chair');
  assert.equal(before.name, 'Banquet Chair');
  assert.deepEqual({ ...result.draft, name: before.name }, before);
});

test('suggestions: text fields follow the product rules (length), and a refused suggestion leaves the draft as it was', () => {
  const before = draft();
  const short = applySuggestion(before, suggest('name', 'ab'), CATEGORY_IDS);
  assert.match(short.error, /3 to 80/);
  assert.equal(short.draft, before);
  assert.match(applySuggestion(before, suggest('description', 'too short'), CATEGORY_IDS).error, /10 to 2000/);
  assert.equal(applySuggestion(before, suggest('nameAr', 'ك'.repeat(81)), CATEGORY_IDS).error.length > 0, true);
  assert.equal(applySuggestion(before, suggest('descriptionAr', 'كرسي مبطن قابل للتكديس'), CATEGORY_IDS).draft.descriptionAr, 'كرسي مبطن قابل للتكديس');
});

test('suggestions: a category must be one of the real category ids', () => {
  assert.equal(applySuggestion(draft(), suggest('categoryId', '9'), CATEGORY_IDS).draft.categoryId, '9');
  assert.match(applySuggestion(draft(), suggest('categoryId', '99'), CATEGORY_IDS).error, /does not exist/);
  assert.match(applySuggestion(draft(), suggest('categoryId', 'Chairs'), CATEGORY_IDS).error, /does not exist/);
  assert.match(applySuggestion(draft(), suggest('categoryId', ''), CATEGORY_IDS).error, /does not exist/);
});

test('suggestions: prices must be valid prices and match the offer type', () => {
  assert.equal(applySuggestion(draft(), suggest('dailyPrice', 3.125), CATEGORY_IDS).draft.dailyPrice, 3.125);
  for (const bad of [0, -1, 100_001, 1.2345, NaN]) assert.notEqual(applySuggestion(draft(), suggest('dailyPrice', bad), CATEGORY_IDS).error, '', String(bad));
  assert.match(applySuggestion(draft({ offerType: 'sale' }), suggest('dailyPrice', 3), CATEGORY_IDS).error, /sale only/);
  assert.match(applySuggestion(draft({ offerType: 'rent' }), suggest('salePrice', 30), CATEGORY_IDS).error, /rent only/);
  assert.equal(applySuggestion(draft({ offerType: 'sale' }), suggest('salePrice', 30), CATEGORY_IDS).draft.salePrice, 30);
});

test('suggestions: a weekly price must stay below 7 days at the daily price', () => {
  const d = draft({ dailyPrice: 2.5, weeklyPrice: null });
  assert.equal(applySuggestion(d, suggest('weeklyPrice', 15, d), CATEGORY_IDS).draft.weeklyPrice, 15);
  assert.match(applySuggestion(d, suggest('weeklyPrice', 17.5, d), CATEGORY_IDS).error, /lower than 7 days/);
});

test('suggestions: condition is one of the four grades, and a note has a length limit', () => {
  for (const grade of ['new', 'like_new', 'good', 'fair']) assert.equal(applySuggestion(draft(), suggest('condition', grade), CATEGORY_IDS).error, '', grade);
  for (const bad of ['damaged', 'excellent', '']) assert.notEqual(applySuggestion(draft(), suggest('condition', bad), CATEGORY_IDS).error, '', bad);
  assert.equal(applySuggestion(draft(), suggest('conditionNote', 'Small scratch on the left leg.'), CATEGORY_IDS).draft.conditionNote, 'Small scratch on the left leg.');
  assert.match(applySuggestion(draft(), suggest('conditionNote', 'x'.repeat(501)), CATEGORY_IDS).error, /500/);
});

test('suggestions: tags are lower case, unique, at most 8 and 30 characters each', () => {
  assert.equal(normalizeTags('Chair, chair , BANQUET,, '), 'chair, banquet');
  assert.equal(normalizeTags(Array.from({ length: 12 }, (_, i) => `tag${i}`)).split(', ').length, 8);
  assert.equal(normalizeTags(['a'.repeat(31), 'ok']), 'ok');
  assert.match(applySuggestion(draft(), suggest('tags', ' , , '), CATEGORY_IDS).error, /no usable tags/);
});

test('suggestions: the review list shows what the field holds now, with category names', () => {
  const d = draft({ name: 'Old name', dailyPrice: null, categoryId: '8' });
  assert.equal(currentText(d, 'name'), 'Old name');
  assert.equal(currentText(d, 'dailyPrice'), '');
  assert.equal(currentText(d, 'categoryId', (id) => (id === '8' ? 'Furniture' : id)), 'Furniture');
  assert.equal(currentText(emptyDraft(), 'categoryId'), '');
  assert.equal(makeSuggestion(d, 'categoryId', '9', 'why', 'Sound & Lighting', (id) => id).display, 'Sound & Lighting');
});

test('suggestions: a field outside the allowed list is refused', () => {
  const rogue = { ...suggest('name', 'x'), field: 'weightKg' } as unknown as Suggestion;
  assert.match(applySuggestion(draft(), rogue, CATEGORY_IDS).error, /cannot suggest/);
});

// ---------- the panel ----------
test('panel: a job fills the list, and nothing is applied by itself', async () => {
  const panel = new SuggestionPanel();
  await panel.run(async () => ({ items: [suggest('name', 'A better name')], notice: 'Check it' }));
  assert.equal(panel.items.length, 1);
  assert.equal(panel.notice, 'Check it');
  assert.equal(panel.applied.size, 0);
  assert.equal(panel.busy, false);
});

test('panel: a failed AI call shows a message and leaves the panel usable', async () => {
  const panel = new SuggestionPanel();
  await panel.run(async () => { throw new AiError('unavailable', 'Ollama is not reachable. Start it and try again.'); });
  assert.equal(panel.error, 'Ollama is not reachable. Start it and try again.');
  assert.equal(panel.items.length, 0);
  assert.equal(panel.busy, false);
  await panel.run(async () => { throw new TypeError('boom'); });
  assert.match(panel.error, /fill in the form yourself/);
  await panel.run(async () => ({ items: [suggest('name', 'Again')] }));
  assert.equal(panel.error, '');
  assert.equal(panel.items.length, 1);
});

test('panel: a new job cancels the previous one, and a cancelled job leaves no message', async () => {
  const panel = new SuggestionPanel();
  let seen: AbortSignal | undefined;
  const first = panel.run(async (signal) => { seen = signal; await new Promise((r) => setTimeout(r, 20)); return { items: [suggest('name', 'stale')] }; });
  const second = panel.run(async () => ({ items: [suggest('name', 'fresh')] }));
  await Promise.all([first, second]);
  assert.equal(seen?.aborted, true);
  assert.deepEqual(panel.items.map((i) => i.value), ['fresh']);
  assert.equal(aiErrorMessage(new AiError('cancelled', 'Cancelled.')), '');
  panel.cancel();
  assert.equal(panel.busy, false);
});

test('panel: clear empties the list and the messages', async () => {
  const panel = new SuggestionPanel();
  await panel.run(async () => ({ items: [suggest('name', 'x')], notice: 'n' }));
  panel.applied.add('name');
  panel.clear();
  assert.deepEqual([panel.items.length, panel.notice, panel.error, panel.applied.size], [0, '', '', 0]);
});
