import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AiError } from '../../../core/ai/models/ai.models';
import { emptyDraft } from '../../../core/services/product-record';
import type { ProductDraft } from '../../../core/services/product-record';
import { applySuggestion } from '../ai/ai-suggestions';
import { buildNote, checkCondition, cleanReport, conditionSuggestions, gradeFor, MAX_PHOTOS } from '../ai/condition-checker';
import type { Finding } from '../ai/condition-checker';

const finding = (changes: Partial<Finding> = {}): Finding => ({ issue: 'Scratch', where: 'left armrest', evidence: 'a 5 cm light line through the paint', severity: 'low', ...changes });
const raw = (overall: string, findings: Finding[] = [], cannotJudge: string[] = []) => ({ overall, findings, cannotJudge });
const seen = { schema: undefined as unknown, task: '', images: [] as string[] };
const fakeAi = (answer: unknown, fail?: Error) => ({
  security: { clean: (t: string, max = 4000) => String(t ?? '').slice(0, max).trim(), untrusted: (l: string, c: string) => `<data source="${l}">${c}</data>` },
  vision: async <T>(task: string, images: string[], schema: unknown) => { seen.task = task; seen.images = images; seen.schema = schema; if (fail) throw fail; return answer as T; },
});
const review = (overall: string, findings: Finding[], cannotJudge: string[] = []) => cleanReport(raw(overall, findings, cannotJudge) as never);
const none = new Set<number>();

test('condition: photos go to the vision model with a task that asks only for what is visible, and the schema demands evidence', async () => {
  const out = await checkCondition(fakeAi(raw('minor wear', [finding()])), ['P1', 'P2'], 'Banquet Chair');
  assert.deepEqual(seen.images, ['P1', 'P2']);
  assert.match(seen.task, /Banquet Chair/);
  assert.match(seen.task, /only what you can SEE/);
  assert.match(seen.task, /Never guess hidden, electrical or structural faults/);
  const schema = seen.schema as { properties: Record<string, { items?: { required: string[] }; enum?: string[] }> };
  assert.deepEqual(schema.properties['findings'].items!.required.sort(), ['evidence', 'issue', 'severity', 'where']);
  assert.deepEqual(schema.properties['overall'].enum, ['no visible damage', 'minor wear', 'visible damage', 'cannot judge']);
  assert.equal(out.findings.length, 1);
});

test('condition: needs 1 to 4 photos and a product name, and says so before calling the model', async () => {
  seen.images = ['untouched'];
  await assert.rejects(checkCondition(fakeAi(raw('minor wear')), [], 'Chair'), (e: unknown) => e instanceof AiError && /at least one photo/.test(e.message));
  await assert.rejects(checkCondition(fakeAi(raw('minor wear')), Array(MAX_PHOTOS + 1).fill('P'), 'Chair'), /at most 4 photos/);
  await assert.rejects(checkCondition(fakeAi(raw('minor wear')), ['P'], '  '), /product name/);
  assert.deepEqual(seen.images, ['untouched']);
});

test('condition: a finding without a location or evidence is dropped and counted, repeats are merged', () => {
  const out = cleanReport(raw('visible damage', [finding(), finding(), finding({ where: '' }), finding({ evidence: '  ' }), finding({ issue: 'Rust', where: 'leg' }), finding({ severity: 'huge' as never })]) as never);
  assert.deepEqual(out.findings.map((f) => f.issue), ['Scratch', 'Rust']);
  assert.equal(out.dropped, 3);
});

test('condition: at most 8 findings and 6 "cannot judge" lines are kept', () => {
  const many = Array.from({ length: 12 }, (_, i) => finding({ issue: `Mark ${i}` }));
  const out = cleanReport(raw('visible damage', many, Array.from({ length: 9 }, (_, i) => `part ${i}`)) as never);
  assert.equal(out.findings.length, 8);
  assert.equal(out.cannotJudge.length, 6);
});

test('grade: it follows what the seller confirmed, never new and never damaged', () => {
  const r = review('visible damage', [finding({ severity: 'low' }), finding({ issue: 'Dent', where: 'seat', severity: 'high' })]);
  assert.equal(gradeFor(r, none), 'like_new'); // nothing confirmed: the best AI offers
  assert.equal(gradeFor(r, new Set([0])), 'good');
  assert.equal(gradeFor(r, new Set([1])), 'fair');
  assert.equal(gradeFor(r, new Set([0, 1])), 'fair');
  for (const confirmed of [none, new Set([0]), new Set([1])]) assert.ok(!['new', 'damaged'].includes(String(gradeFor(r, confirmed))));
});

test('grade: photos that cannot be judged give no grade, whatever the seller ticks', () => {
  const r = review('cannot judge', [finding()]);
  assert.equal(gradeFor(r, new Set([0])), null);
  assert.deepEqual(conditionSuggestions(emptyDraft(), r, new Set([0]), true).items, []);
  assert.ok(conditionSuggestions(emptyDraft(), r, none, true).facts.some((f) => /could not be judged/.test(f)));
});

test('note: only confirmed defects, marked as AI-assisted and confirmed by the seller, within 500 characters', () => {
  const r = review('visible damage', [finding(), finding({ issue: 'Rust', where: 'back leg' })]);
  assert.equal(buildNote(r, new Set([1])), 'Checked from photos with AI help and confirmed by the seller. Defects: Rust (back leg).');
  assert.equal(buildNote(r, none), 'Checked from photos with AI help and confirmed by the seller. No defects confirmed.');
  const long = review('visible damage', Array.from({ length: 8 }, (_, i) => finding({ issue: `A rather long description of defect number ${i}`, where: 'on the upper left corner of the folding frame' })));
  const note = buildNote(long, new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.ok(note.length <= 500);
  assert.match(note, /and \d+ more\.$/);
});

test('suggestions: with findings nothing is offered until the seller has reviewed them', () => {
  const r = review('minor wear', [finding()]);
  assert.deepEqual(conditionSuggestions(emptyDraft(), r, none, false).items, []);
  const after = conditionSuggestions(emptyDraft(), r, new Set([0]), true);
  assert.deepEqual(after.items.map((s) => s.field), ['condition', 'conditionNote']);
  assert.equal(after.items[0].value, 'good');
  assert.equal(after.items[0].display, 'Good');
});

test('suggestions: with no findings they are offered at once, as like new with a note that no defect was confirmed', () => {
  const r = review('no visible damage', []);
  const out = conditionSuggestions(emptyDraft(), r, none, false);
  assert.equal(out.items[0].value, 'like_new');
  assert.match(String(out.items[1].value), /No defects confirmed/);
  assert.ok(out.facts.some((f) => /not a safety inspection/.test(f)));
});

test('suggestions: using them fills only condition and conditionNote, through the product rules', () => {
  const r = review('minor wear', [finding()]);
  const items = conditionSuggestions({ ...emptyDraft(), condition: 'new', conditionNote: 'Old note' }, r, new Set([0]), true).items;
  assert.deepEqual(items.map((s) => s.current), ['new', 'Old note']);
  let form: ProductDraft = { ...emptyDraft(), condition: 'new', conditionNote: 'Old note' };
  for (const s of items) { const result = applySuggestion(form, s, []); assert.equal(result.error, '', s.field); form = result.draft; }
  assert.deepEqual([form.condition, form.conditionNote.startsWith('Checked from photos')], ['good', true]);
  assert.deepEqual([form.name, form.salePrice, form.weightKg, form.status], ['', null, null, 'published']);
});

test('condition: a model failure reaches the panel as the engine error', async () => {
  await assert.rejects(checkCondition(fakeAi(raw('minor wear'), new AiError('unavailable', 'The model qwen3-vl:4b-instruct is not installed in Ollama.')), ['P'], 'Chair'), /qwen3-vl/);
});
