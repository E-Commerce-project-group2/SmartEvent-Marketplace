import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AiError } from '../../../core/ai/models/ai.models';
import { checkImageFile, downloadName, enhanceImage, LIGHTING_CHOICES, lightingPercent } from '../ai/image-enhancer';
import type { EnhanceIo } from '../ai/image-enhancer';

const file = (name = 'chair.png', type = 'image/png', size = 5000): File => ({ name, type, size }) as unknown as File;
const adjusted: { percent: number }[] = [];
const io: EnhanceIo = {
  adjust: async (blob, percent) => { adjusted.push({ percent }); return { tag: `lit-${percent}`, from: blob } as unknown as Blob; },
  url: (blob) => `blob:${(blob as unknown as { tag?: string; name?: string }).tag ?? (blob as unknown as { name?: string }).name}`,
};
const calls: { workflow: string; image: unknown; prompt?: unknown }[] = [];
const fakeAi = (behaviour: 'ok' | 'down' | 'cancelled' = 'ok') => ({
  generate: async (request: { workflow: string; image?: Blob; prompt?: string }) => {
    calls.push({ workflow: request.workflow, image: request.image, prompt: request.prompt });
    if (behaviour === 'down') throw new AiError('unavailable', 'ComfyUI is not reachable. Start it and try again.');
    if (behaviour === 'cancelled') throw new AiError('cancelled', 'Cancelled.');
    // the engine's ImageResult grew (generated, label, workflow, basedOnUpload, elapsedMs); the enhancer reads only url, seed and requestId
    return { url: 'blob:enhanced', seed: 1, requestId: 'r', generated: true, label: 'Enhanced', workflow: request.workflow, basedOnUpload: true, elapsedMs: 1 } as never;
  },
});

test('lighting: the four choices map to fixed brightness levels, and anything else leaves the light alone', () => {
  assert.deepEqual(LIGHTING_CHOICES.map(lightingPercent), [100, 112, 125, 88]);
  assert.equal(lightingPercent('weird' as never), 100);
});

test('enhance: it adjusts the lighting, then runs the product-enhance workflow on that picture, with no prompt that could repaint it', async () => {
  adjusted.length = 0; calls.length = 0;
  const out = await enhanceImage(fakeAi(), file(), 'brighter', io);
  assert.deepEqual(adjusted, [{ percent: 112 }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].workflow, 'product-enhance');
  assert.equal((calls[0].image as { tag: string }).tag, 'lit-112');
  assert.equal(calls[0].prompt, undefined); // a plain scale and sharpen, no generated content
  assert.equal(out.mode, 'enhanced');
  assert.equal(out.enhancedUrl, 'blob:enhanced');
  assert.equal(out.originalUrl, 'blob:chair.png');
  assert.match(out.note, /any damage stays visible/);
});

test('enhance: "keep" does not touch the lighting at all', async () => {
  adjusted.length = 0; calls.length = 0;
  await enhanceImage(fakeAi(), file(), 'keep', io);
  assert.deepEqual(adjusted, []);
  assert.equal((calls[0].image as File).name, 'chair.png');
});

test('enhance: when ComfyUI is not available the lighting-only picture is offered, with the reason', async () => {
  const out = await enhanceImage(fakeAi('down'), file(), 'much brighter', io);
  assert.equal(out.mode, 'lighting-only');
  assert.equal(out.enhancedUrl, 'blob:lit-125');
  assert.match(out.note, /Only the lighting was changed\. The sharpen and enlarge step was skipped: ComfyUI is not reachable/);
});

test('enhance: with nothing to offer (no lighting change and no ComfyUI) the failure is shown, not hidden', async () => {
  await assert.rejects(enhanceImage(fakeAi('down'), file(), 'keep', io), /ComfyUI is not reachable/);
});

test('enhance: a cancelled job is not turned into a result', async () => {
  await assert.rejects(enhanceImage(fakeAi('cancelled'), file(), 'brighter', io), (e: unknown) => e instanceof AiError && e.code === 'cancelled');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(enhanceImage({ generate: async () => { throw new Error('x'); } }, file(), 'brighter', io, controller.signal));
});

test('enhance: only JPG, PNG or WEBP under 10 MB, checked before anything runs', async () => {
  adjusted.length = 0; calls.length = 0;
  assert.throws(() => checkImageFile(file('a.gif', 'image/gif')), /JPG, PNG or WEBP/);
  assert.throws(() => checkImageFile(file('a.png', 'image/png', 10 * 1024 * 1024 + 1)), /larger than 10 MB/);
  await assert.rejects(enhanceImage(fakeAi(), file('a.pdf', 'application/pdf'), 'brighter', io), /JPG, PNG or WEBP/);
  assert.deepEqual([adjusted.length, calls.length], [0, 0]);
});

test('download: the file name is clean and says it is enhanced, and the result is a download, never a replacement of a product photo', async () => {
  assert.equal(downloadName('My Chair (red).PNG'), 'My-Chair-red-enhanced.jpg');
  assert.equal(downloadName('كرسي.jpg'), 'كرسي-enhanced.jpg');
  assert.equal(downloadName('///.png'), 'product-photo-enhanced.jpg');
  const out = await enhanceImage(fakeAi(), file('chair.png'), 'brighter', io);
  assert.equal(out.filename, 'chair-enhanced.jpg');
  assert.deepEqual(Object.keys(out).sort(), ['enhancedUrl', 'filename', 'mode', 'note', 'originalUrl']); // no field that could write to a product
});
