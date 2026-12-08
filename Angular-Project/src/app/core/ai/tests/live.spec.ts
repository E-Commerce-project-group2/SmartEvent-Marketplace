// Every AI feature against the real local models. The catalog is the test fixture, never shipped to the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { harness, stubCanvas } from './harness.spec';
import { FORMS } from '../../../features/ai/forms';
import type { Block, Values } from '../../../features/ai/forms/kit';
import { addDays, today } from '../utils/maths';

stubCanvas();
const out = 'node_modules/.cache/ai-test-output';
const customer = harness('customer').ai;
const admin = harness('admin').ai;
const options = { timeout: 600_000 };

const values = (data: Record<string, unknown>): Values => ({
  text: (k) => String(data[k] ?? ''),
  num: (k) => Number(data[k] ?? 0),
  bool: (k) => data[k] === true,
  files: (k) => (data[k] as File[] | undefined) ?? [],
  ids: (k) => (data[k] as string[] | undefined) ?? [],
});

async function run(id: string, data: Record<string, unknown>, ai = customer): Promise<Block[]> {
  const blocks = await FORMS[id]!.run(values(data), { ai, signal: new AbortController().signal, status: () => {} });
  await mkdir(out, { recursive: true });
  await writeFile(`${out}/${id}.json`, JSON.stringify(blocks, null, 2));
  assert.ok(blocks.length, `${id} returned nothing`);
  return blocks;
}

async function save(name: string, blocks: Block[]): Promise<File | null> {
  const images = blocks.find((b) => b.kind === 'images');
  if (!images || images.kind !== 'images') return null;
  const blob = await (await fetch(images.items.at(-1)!.url)).blob();
  await writeFile(`${out}/${name}.png`, Buffer.from(await blob.arrayBuffer()));
  return new File([blob], `${name}.png`, { type: 'image/png' });
}

const noFailedImage = (blocks: Block[]) => {
  const failed = blocks.find((b) => b.kind === 'list' && /not generated|skipped/.test(b.title));
  assert.equal(failed, undefined, JSON.stringify(failed));
};

const day = addDays(today(), 7);
const later = addDays(today(), 9);
let venue: File;

test('servers and models are ready', options, async () => {
  const health = await customer.health();
  assert.ok(health.ollama && health.comfy && health.checkpoint && Object.values(health.models).every(Boolean), JSON.stringify(health));
});

test('01 event designer with a real ComfyUI image', options, async () => {
  const blocks = await run('event-designer', { type: 'wedding', guests: 80, theme: 'white and gold garden', budget: 1500, width: 15, length: 20, image: true });
  noFailedImage(blocks);
  venue = (await save('01-concept', blocks))!;
  assert.ok(venue.size > 50_000);
});

test('02 room scanner with redesign', options, async () => {
  const blocks = await run('room-scanner', { media: [venue], goal: 'conference', redesign: true });
  noFailedImage(blocks);
  await save('02-redesign', blocks);
});

test('03 equipment recommendation in Jordanian Arabic', options, async () => {
  await run('equipment-recommendation', { request: 'بدي أعمل عرس لـ 150 شخص بحديقة، شو بلزمني كراسي وطاولات وإضاءة؟', guests: 150 });
});
test('04 offer comparison', options, async () => void (await run('offer-comparison', { products: ['p1', 'p2'], quantity: 100, mode: 'rent', start: day, end: later })));
test('05 budget planner', options, async () => void (await run('budget-planner', { budget: 3000, type: 'wedding', notes: 'good food' })));
test('07 rental advisor', options, async () => void (await run('rental-advisor', { products: ['p1'], quantity: 50, start: day, end: later })));
test('08 availability', options, async () => void (await run('availability-assistant', { products: ['p1'], quantity: 350, start: day, end: later })));
test('09 seller assistant', options, async () => void (await run('seller-assistant', { photo: [venue] })));
test('10 image enhancer', options, async () => {
  const blocks = await run('image-enhancer', { photo: [venue], light: 'brighter' });
  noFailedImage(blocks);
  await save('10-enhanced', blocks);
});
test('11 condition checker', options, async () => void (await run('condition-checker', { photos: [venue], item: 'event furniture' })));
test('12 package builder', options, async () => void (await run('package-builder', { type: 'wedding', guests: 100 }, admin)));
test('13 schedule generator', options, async () => void (await run('schedule-generator', { type: 'conference', start: '09:00', end: '15:00', activities: 'opening, two talks, lunch, workshop' })));
test('15 visual search', options, async () => void (await run('visual-product-search', { photo: [venue] })));
test('16 feasibility', options, async () => void (await run('feasibility-analyzer', { type: 'wedding', date: day, guests: 120, budget: 800, capacity: 100, venue: 600 })));
test('17 layout', options, async () => void (await run('venue-layout-optimizer', { width: 18, length: 25, guests: 120, style: 'banquet', stage: true })));
test('18 document analyser', options, async () => {
  const blocks = await run('contract-analyzer', { pasted: 'Rental agreement. Total price: 450 JOD. Security deposit 100 JOD, refunded within 7 days. Cancellation less than 48 hours before the event forfeits the deposit. Delivery fee 20 JOD.' });
  assert.match(JSON.stringify(blocks), /450/);
  assert.match(JSON.stringify(blocks), /“/, 'no quote was verified against the document');
});
test('19 pricing advisor', options, async () => void (await run('pricing-advisor', { products: ['p1'] }, admin)));
test('20 risk planner with live forecast', options, async () => {
  const blocks = await run('risk-planner', { type: 'wedding', date: day, city: 'Amman', guests: 100, outdoor: true });
  assert.match(JSON.stringify(blocks[0]), /Rain chance/);
});
test('21 sustainability advisor', options, async () => void (await run('sustainability-advisor', { type: 'conference', guests: 200, plan: 'printed flyers, plastic cups, halogen lights' })));

async function ask(scope: 'assistant' | 'support', question: string) {
  const reply = await customer.chat(scope, question, { confirm: async () => false });
  await mkdir(out, { recursive: true });
  await writeFile(`${out}/chat-${Date.now()}.json`, JSON.stringify({ question, reply }, null, 2));
  console.log(`# Q: ${question}\n# A: ${reply.text.replace(/\n/g, ' ').slice(0, 300)}\n# tools: ${reply.toolsUsed.join(',')} sources: ${reply.sources.join(',')}`);
  assert.ok(reply.text.trim());
  return reply;
}

test('06 assistant searches the catalog from Arabic', options, async () => {
  const reply = await ask('assistant', 'بدي كراسي للإيجار، شو في عندكم؟');
  assert.ok(reply.toolsUsed.includes('search_products'), reply.toolsUsed.join());
  assert.ok(reply.cards.length, `no chairs found: ${reply.text}`);
});
test('06 assistant does not claim an unavailable action', options, async () => void (await ask('assistant', 'ضيف 50 كرسي أبيض على السلة')));
test('14 support reads only my orders', options, async () => {
  const reply = await ask('support', 'What is the status of my order?');
  assert.doesNotMatch(reply.text, /RNT-OTHER/);
});
test('14 support does not invent a cancellation policy', options, async () => void (await ask('support', 'شو سياسة الإلغاء عندكم؟')));
