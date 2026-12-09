// Translation check (requirement #31).  node scripts/i18n-check.mjs [--list] [--write-baseline]   (from Angular-Project)
//
// 1. Every key used as  'key' | t  in a template or  .t('key')  in TypeScript must exist in core/i18n/i18n.ts with a non-empty
//    English AND Arabic text.  Missing keys fail the check (exit 1).
// 2. Static English text still written directly in templates (text between tags and the placeholder, title, aria-label and alt
//    attributes) is counted per file. This is the untranslated-interface measure. It may only go down: if a file has more
//    untranslated strings than scripts/i18n-baseline.json allows, the check fails, so new untranslated text cannot slip in.
//    --write-baseline records the current counts (use it only after translating, never to hide new English text).
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const root = 'src/app';
const dictFile = 'src/app/core/i18n/i18n.ts';
const baselineFile = 'scripts/i18n-baseline.json';
const args = new Set(process.argv.slice(2));

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

// --- dictionary ---------------------------------------------------------------------------------------------------------
const dictSource = [await readFile(dictFile, 'utf8'), await readFile('src/app/core/i18n/page-dictionary.ts', 'utf8'), await readFile('src/app/core/i18n/message-dictionary.ts', 'utf8')].join('\n');
const dict = new Map();
for (const m of dictSource.matchAll(/^\s*["']([\w.-]+)["']\s*:\s*\{\s*en:\s*(["'`])((?:\\.|(?!\2).)*)\2\s*,\s*ar:\s*(["'`])((?:\\.|(?!\4).)*)\4\s*\}/gm)) {
  dict.set(m[1], { en: m[3], ar: m[5] });
}

// --- templates ----------------------------------------------------------------------------------------------------------
const files = (await walk(root)).filter((f) => (f.endsWith('.html') || (f.endsWith('.ts') && !f.endsWith('.spec.ts'))) && !f.includes(`${join('core', 'i18n')}`) && !f.includes(join('ai', 'tests')) && !f.includes('design-system'));
const templates = [];
const tsKeys = [];
for (const f of files) {
  const src = await readFile(f, 'utf8');
  if (f.endsWith('.html')) templates.push({ file: f, text: src });
  else {
    for (const m of src.matchAll(/template:\s*`((?:\\`|[^`])*)`/g)) templates.push({ file: f, text: m[1] });
    for (const m of src.matchAll(/\.t\(\s*'([\w.-]+)'/g)) tsKeys.push({ file: f, key: m[1] });
  }
}

const usedKeys = [...tsKeys];
const ATTRS = /\s(placeholder|title|aria-label|alt)="([^"{}]*[A-Za-z][^"{}]*)"/g;
/** Text that is code, a symbol or a brand, not an interface sentence. */
const IGNORE = /^((?:&[a-z]+;|[\s\W])+|\S+@example\.com|https?:\/\/\S*|Ensemble|SmartEvent|JOD|USD|EUR|QR|AI|PDF|CSV|ID|N\/A|OK|x|ms|·\s*ms|×|—|·|&[a-z]+;|[\W\d_]+)$/;

function untranslated(text) {
  const found = [];
  // drop comments, interpolations, bound attributes and whole tags' attribute lists except the literal ones we check
  const clean = text.replace(/<!--[\s\S]*?-->/g, ' ').replace(/\{\{[\s\S]*?\}\}/g, ' ');
  for (const m of clean.matchAll(ATTRS)) if (!IGNORE.test(m[2].trim())) found.push(`${m[1]}="${m[2].trim()}"`);
  // tags are removed quote-aware (a bound attribute may contain > ), and Angular control flow (@if (...) {, } @else {, @for, @let ...;)
  // is code, not interface text
  const textOnly = clean
    .replace(/<[a-zA-Z/!](?:"[^"]*"|'[^']*'|[^'">])*>/g, '\n')
    .replace(/@let\s[^;]*;/g, '\n')
    .replace(/@(?:if|for|switch|case|defer|placeholder|loading|empty|default|else(?:\s+if)?)\b\s*(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?\s*\{/g, '\n')
    .replace(/[{}]/g, '\n');
  for (const raw of textOnly.split('\n')) {
    const s = raw.replace(/&nbsp;/g, ' ').trim();
    if (!s || !/[A-Za-z]{2,}/.test(s) || IGNORE.test(s)) continue;
    found.push(s);
  }
  return found;
}

const perFile = {};
let staticTotal = 0;
let translatedUses = 0;
for (const { file, text } of templates) {
  for (const m of text.matchAll(/'([\w.-]+)'\s*\|\s*t\b/g)) usedKeys.push({ file, key: m[1] });
  translatedUses += [...text.matchAll(/\|\s*t\b/g)].length;
  const list = untranslated(text);
  const rel = relative('.', file).replaceAll('\\', '/');
  perFile[rel] = (perFile[rel] ?? []).concat(list);
  staticTotal += list.length;
}

// --- results ------------------------------------------------------------------------------------------------------------
const problems = [];
for (const { file, key } of usedKeys) {
  const entry = dict.get(key);
  if (!entry) problems.push(`missing key '${key}' (${relative('.', file)})`);
  else if (!entry.en.trim() || !entry.ar.trim()) problems.push(`key '${key}' has an empty ${entry.en.trim() ? 'Arabic' : 'English'} text`);
}
for (const [key, entry] of dict) if (!entry.ar.trim()) problems.push(`key '${key}' has no Arabic text`);

const counts = Object.fromEntries(Object.entries(perFile).map(([f, l]) => [f, l.length]).filter(([, n]) => n > 0).sort());
const templateCount = Object.keys(perFile).length;
const fullyTranslated = Object.values(perFile).filter((l) => l.length === 0).length;
const covered = translatedUses / (translatedUses + staticTotal || 1);

console.log(`dictionary keys: ${dict.size}`);
console.log(`templates: ${templateCount}; with no static English text left: ${fullyTranslated}`);
console.log(`translated text uses: ${translatedUses}; static English strings left: ${staticTotal}; string coverage: ${(covered * 100).toFixed(1)}%`);
if (args.has('--list')) for (const [f, l] of Object.entries(perFile)) if (l.length) console.log(`\n${f} (${l.length})\n  ${l.join('\n  ')}`);

if (args.has('--write-baseline')) {
  await writeFile(baselineFile, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`baseline written: ${baselineFile}`);
} else {
  let baseline = {};
  try { baseline = JSON.parse(await readFile(baselineFile, 'utf8')); } catch { /* no baseline: every static string counts as new */ }
  for (const [f, n] of Object.entries(counts)) if (n > (baseline[f] ?? 0)) problems.push(`${f}: ${n} untranslated strings, baseline allows ${baseline[f] ?? 0}`);
}

if (problems.length) {
  console.error(`\nFAILED (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('\nOK: no missing keys, no new untranslated strings.');
