// Products & Inventory tests with Node's own runner (no extra packages). From Angular-Project:
//   node src/app/members/abdallah/tests/run.mjs
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const here = 'src/app/members/abdallah/tests';
const out = 'node_modules/.cache/abdallah-tests';
const files = readdirSync(here).filter((name) => name.endsWith('.spec.ts')).map((name) => name.replace(/\.ts$/, ''));

await rm(out, { recursive: true, force: true });
await build({
  entryPoints: files.map((f) => `${here}/${f}.ts`),
  outdir: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  tsconfig: 'tsconfig.json',
  logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map((f) => resolve(out, `${f}.mjs`))], { stdio: 'inherit' });
process.exit(result.status ?? 1);
