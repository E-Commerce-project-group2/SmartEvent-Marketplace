// Measures the real engine on this machine (Ollama + ComfyUI + RTX 3070 Laptop 8 GB). Nothing here is simulated.
// Run: node src/app/core/ai/tests/bench.mjs <label>   (results: node_modules/.cache/ai-bench/<label>.json)
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { harness, stubCanvas } from './harness.spec';
import { AiGatewayService } from '../services/ai-gateway.service';
import { AI_CONFIG } from '../config/ai.config';
import { obj, str } from '../validators/schema';

stubCanvas();
const label = process.argv[2] ?? 'run';
// AI_BENCH_SET="comfy.freeAfterEachImage=true,keepAlive.embedding=0" tries a setting without editing the source
for (const pair of (process.env['AI_BENCH_SET'] ?? '').split(',').filter(Boolean)) {
  const [path, value] = pair.split('=');
  const keys = path!.split('.');
  const target = keys.slice(0, -1).reduce((o, k) => (o as Record<string, unknown>)[k], AI_CONFIG as unknown) as Record<string, unknown>;
  target[keys.at(-1)!] = value === 'true' ? true : value === 'false' ? false : Number.isNaN(Number(value)) ? value : Number(value);
  console.log(`setting ${path} = ${value}`);
}
const { ai, injector } = harness('customer');
const gateway = injector.get(AiGatewayService);
const rows: { step: string; ms: number; vramMiB: number; note?: string }[] = [];

const vram = () => {
  const out = spawnSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).stdout.trim();
  return Number(out.split('\n')[0]) || 0;
};
async function time<T>(step: string, job: () => Promise<T>, note = ''): Promise<T> {
  const t0 = performance.now();
  const result = await job();
  rows.push({ step, ms: Math.round(performance.now() - t0), vramMiB: vram(), ...(note ? { note } : {}) });
  console.log(`${step.padEnd(46)} ${String(rows.at(-1)!.ms).padStart(7)} ms  VRAM ${rows.at(-1)!.vramMiB} MiB`);
  return result;
}
const unload = () => gateway.gpu.run(() => gateway.unloadOllama());
const tiny = () => gateway.chat({ model: 'agent', messages: [{ role: 'user', content: 'Reply with the single word: ok' }] });
const structured = () => ai.structured<{ a: string }>({ system: 'Answer briefly.', user: 'Name one colour.', schema: obj({ a: str() }) });
const ask = (scope: 'assistant' | 'support', q: string) => ai.chat(scope, q, { confirm: async () => false });

const photo = new File([await readFile('node_modules/.cache/ai-test-output/01-concept.png')], 'p.png', { type: 'image/png' });
const { prepareImage } = await import('../utils/media');
const image = (await prepareImage(photo)).base64;

await unload();
await time('embed 1 text, model cold', () => gateway.embed(['folding chairs for a wedding']));
await time('embed 1 text, warm', () => gateway.embed(['round tables for a conference']));
await unload();
await time('qwen3.5:9b tiny chat, cold load', tiny);
await time('qwen3.5:9b tiny chat, warm', tiny);
await time('structured JSON answer, warm', structured);
await time('assistant chat with tool call (RAG+tool), warm', () => ask('assistant', 'I need 100 white chairs for rent, what do you have?'));
await time('assistant chat, same question again', () => ask('assistant', 'I need 100 white chairs for rent, what do you have?'));
await time('support chat, RAG answer', () => ask('support', 'How does account approval work for companies?'));
await time('vision (Qwen3-VL 4b) after the 9b model', () => ai.vision('Describe the scene.', [image], obj({ description: str() })));
await time('vision again, warm', () => ai.vision('Describe the scene.', [image], obj({ description: str() })));
await time('qwen3.5:9b chat after vision (swap back)', tiny);
await time('3 parallel tiny chats (queued), total', async () => void (await Promise.all([tiny(), tiny(), tiny()])));
await time('image 1024x768 18 steps, after LLM (unload+load SDXL)', () => ai.generate({ workflow: 'text-to-image', prompt: 'a wedding hall with white chairs and warm lights, photo' }));
await time('image again, ComfyUI models freed in between', () => ai.generate({ workflow: 'text-to-image', prompt: 'a conference room with round tables, photo' }));
await time('qwen3.5:9b tiny chat after image (reload)', tiny);
rows.push({ step: 'node heap used (MiB)', ms: 0, vramMiB: 0, note: String(Math.round(process.memoryUsage().heapUsed / 1048576)) });

await mkdir('node_modules/.cache/ai-bench', { recursive: true });
await writeFile(`node_modules/.cache/ai-bench/${label}.json`, JSON.stringify({ label, at: new Date().toISOString(), rows }, null, 2));
