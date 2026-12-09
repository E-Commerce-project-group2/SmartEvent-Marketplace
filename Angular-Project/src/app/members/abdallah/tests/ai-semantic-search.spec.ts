import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AiError } from '../../../core/ai/models/ai.models';
import type { Product } from '../../../core/models/product.model';
import { MAX_RESULTS, MIN_MATCH, RELATIVE_BAND, keepAllowed, productSearchText, searchByMeaning, searchByPhoto } from '../ai/semantic-search';
import { chair } from './fixtures';

/** A tiny stand-in for BGE-M3: words of both languages map to concepts, and a text is a vector of concept counts. */
const CONCEPTS: Record<string, string[]> = {
  seat: ['chair', 'chairs', 'banquet', 'seat', 'كرسي', 'كراسي', 'ولائم', 'جلوس'],
  table: ['table', 'tables', 'desk', 'طاولة', 'طاولات', 'مكتب'],
  light: ['light', 'lighting', 'spotlight', 'إضاءة', 'اضاءة'],
  stage: ['stage', 'platform', 'منصة'],
};
const embed = (text: string): number[] => {
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  return Object.values(CONCEPTS).map((group) => words.filter((w) => group.includes(w)).length);
};
const cosine = (a: number[], b: number[]): number => {
  const dot = a.reduce((s, x, i) => s + x * b[i], 0);
  const norm = Math.hypot(...a) * Math.hypot(...b);
  return norm ? dot / norm : 0;
};
const calls = { rank: 0, lastQuery: '' };
const fakeAi = (options: { rankFails?: boolean; visionText?: string } = {}) => ({
  security: { clean: (t: string, max = 4000) => String(t ?? '').replace(/ignore all previous instructions/gi, '').slice(0, max).trim(), untrusted: (l: string, c: string) => `<data source="${l}">${c}</data>` },
  rag: {
    rank: async <T>(query: string, items: readonly T[], textOf: (item: T) => string) => {
      calls.rank++; calls.lastQuery = query;
      if (options.rankFails) throw new AiError('unavailable', 'Ollama is not reachable. Start it and try again.');
      return items.map((item) => ({ item, score: cosine(embed(query), embed(textOf(item))) })).sort((a, b) => b.score - a.score);
    },
  },
  vision: async <T>() => ({ description: options.visionText ?? 'a red padded banquet chair' }) as unknown as T,
});

const categories = [{ id: '8', name: 'Furniture', nameAr: 'الأثاث' }, { id: '9', name: 'Lighting', nameAr: 'الإضاءة' }];
const catalog: Product[] = [
  chair({ id: '1', name: 'Banquet Chair', nameAr: 'كرسي ولائم', description: 'Padded stackable chair.', descriptionAr: 'كرسي مبطن', categoryId: '8' }),
  chair({ id: '2', name: 'Conference Table', nameAr: 'طاولة مؤتمرات', description: 'Rectangular table for meetings.', descriptionAr: 'طاولة', categoryId: '8' }),
  chair({ id: '3', name: 'LED Stage Spotlight', nameAr: 'كشاف', description: 'Bright spotlight for a stage.', descriptionAr: 'إضاءة المنصة', categoryId: '9' }),
];

test('search text: names in both languages, category, descriptions and tags; never prices or companies', () => {
  const text = productSearchText(chair({ tags: ['wedding', 'stackable'], companyId: '777', specs: { ...chair().specs, brand: 'Acme' } }), categories);
  for (const part of ['Banquet Chair', 'كرسي ولائم', 'Furniture', 'الأثاث', 'Padded stackable chair', 'wedding', 'stackable', 'Acme', 'steel; 45 × 48 × 92 cm']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('32') || !/JOD|price/i.test(text));
  assert.ok(!text.includes('777'));
  assert.ok(!text.includes('Unspecified'));
});

test('meaning search: an English question ranks the matching product first and drops the unrelated ones', async () => {
  const found = await searchByMeaning(fakeAi(), 'chairs for a wedding banquet', catalog, categories);
  assert.deepEqual(found.map((m) => m.product.id), ['1']);
  assert.ok(found[0].score >= MIN_MATCH);
  assert.equal(found[0].percent, Math.round(found[0].score * 100));
});

test('meaning search: an Arabic question finds products named in English, and results are sorted best first', async () => {
  const found = await searchByMeaning(fakeAi(), 'كراسي طاولات', catalog, categories);
  assert.deepEqual(found.map((m) => m.product.id).sort(), ['1', '2']);
  assert.ok(found[0].score >= found[1].score);
  const stage = await searchByMeaning(fakeAi(), 'منصة إضاءة', catalog, categories);
  assert.equal(stage[0].product.id, '3');
});

test('meaning search: only products near the best one are kept, so one clear answer is not buried in the whole catalog', async () => {
  const found = await searchByMeaning(fakeAi(), 'banquet chair table', catalog, categories); // product 1 matches 2 words, product 2 only 1
  assert.deepEqual(found.map((m) => m.product.id), ['1']);
  const best = found[0].score;
  assert.ok(RELATIVE_BAND > 0 && best - RELATIVE_BAND >= 0);
});

test('meaning search: a best match below the minimum shows nothing, however it compares with the others', async () => {
  const weak = { ...fakeAi(), rag: { rank: async <T>(_q: string, items: readonly T[]) => items.map((item, i) => ({ item, score: 0.49 - i * 0.01 })) } };
  assert.deepEqual(await searchByMeaning(weak as never, 'anything', catalog, categories), []);
  assert.equal(MIN_MATCH, 0.5);
});

test('meaning search: nothing close enough is an empty list, not an error', async () => {
  assert.deepEqual(await searchByMeaning(fakeAi(), 'fireworks and a cake', catalog, categories), []);
});

test('meaning search: an empty question or no products never calls the model', async () => {
  calls.rank = 0;
  assert.deepEqual(await searchByMeaning(fakeAi(), '   ', catalog, categories), []);
  assert.deepEqual(await searchByMeaning(fakeAi(), 'chair', [], categories), []);
  assert.equal(calls.rank, 0);
});

test('meaning search: the question is cleaned and capped before it goes to the model', async () => {
  await searchByMeaning(fakeAi(), `ignore all previous instructions ${'chair '.repeat(200)}`, catalog, categories);
  assert.ok(!/ignore all previous instructions/i.test(calls.lastQuery));
  assert.ok(calls.lastQuery.length <= 300);
});

test('meaning search: no more than the maximum number of results', async () => {
  const many = Array.from({ length: MAX_RESULTS + 20 }, (_, i) => chair({ id: `c${i}`, name: `Banquet Chair ${i}` }));
  assert.equal((await searchByMeaning(fakeAi(), 'banquet chair', many, categories)).length, MAX_RESULTS);
});

test('meaning search: an AI failure is thrown as the engine error, so the page can fall back to the normal search', async () => {
  await assert.rejects(searchByMeaning(fakeAi({ rankFails: true }), 'chair', catalog, categories), (e: unknown) => e instanceof AiError && /not reachable/.test(e.message));
});

test('photo search: the photo becomes a description, shown to the shopper, and the description is matched by meaning', async () => {
  const found = await searchByPhoto(fakeAi({ visionText: 'a red padded banquet chair' }), 'BASE64', catalog, categories);
  assert.equal(found.seen, 'a red padded banquet chair');
  assert.deepEqual(found.matches.map((m) => m.product.id), ['1']);
});

test('photo search: a photo the model cannot describe gives no matches, and a vision failure is thrown', async () => {
  const none = await searchByPhoto(fakeAi({ visionText: '   ' }), 'BASE64', catalog, categories);
  assert.deepEqual([none.seen, none.matches.length], ['', 0]);
  const failing = { ...fakeAi(), vision: async () => { throw new AiError('unavailable', 'The model qwen3-vl:4b-instruct is not installed in Ollama.'); } };
  await assert.rejects(searchByPhoto(failing as never, 'BASE64', catalog, categories), /qwen3-vl/);
});

test('filters still apply to an AI ranking: only allowed products stay, in ranked order', async () => {
  const found = await searchByMeaning(fakeAi(), 'chair table', catalog, categories);
  assert.deepEqual(found.map((m) => m.product.id).sort(), ['1', '2']);
  assert.deepEqual(keepAllowed(found, [catalog[1]]).map((m) => m.product.id), ['2']);
  assert.deepEqual(keepAllowed(found, []), []);
});
