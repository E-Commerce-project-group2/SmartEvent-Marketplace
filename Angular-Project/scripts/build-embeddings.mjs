// Precomputes BGE-M3 vectors of the knowledge base. Run from Angular-Project: node scripts/build-embeddings.mjs
// Optional: the app embeds on the fly when this file is missing or out of date.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const dir = 'public/ai';

// must match core/ai/utils/text.ts
const hash = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
};

const files = JSON.parse(await readFile(`${dir}/knowledge/index.json`, 'utf8'));
const texts = [];
for (const file of files) {
  const markdown = await readFile(`${dir}/knowledge/${file}`, 'utf8');
  texts.push(...markdown.split(/^##\s+/m).slice(1).map((s) => s.trim()).filter(Boolean));
}
const response = await fetch(`${OLLAMA}/api/embed`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: 'bge-m3', input: texts }),
});
if (!response.ok) throw new Error(`Ollama answered ${response.status}`);
const { embeddings } = await response.json();
const vectors = Object.fromEntries(texts.map((t, i) => [hash(t), embeddings[i].map((v) => Math.round(v * 1e5) / 1e5)]));
await mkdir(`${dir}/embeddings`, { recursive: true });
await writeFile(`${dir}/embeddings/knowledge.json`, JSON.stringify({ model: 'bge-m3', vectors }));
console.log(`Embedded ${texts.length} knowledge sections.`);
