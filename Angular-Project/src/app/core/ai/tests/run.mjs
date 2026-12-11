// AI tests with Node's own runner (no extra packages). From Angular-Project:
//   node src/app/core/ai/tests/run.mjs          unit tests, no AI servers needed
//   node src/app/core/ai/tests/run.mjs live     also runs every feature on the real Ollama and ComfyUI
import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const here = 'src/app/core/ai/tests';
const out = 'node_modules/.cache/ai-tests';
const mode = process.argv[2] ?? 'unit';
const files = mode === 'live' ? ['unit', 'authorization', 'core', 'catalog', 'live'] : ['unit', 'authorization', 'core', 'catalog', 'cart-plan'];

await rm(out, { recursive: true, force: true });
await build({
  entryPoints: files.map((f) => `${here}/${f}.spec.ts`),
  outdir: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  tsconfig: 'tsconfig.json',
  logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map((f) => resolve(out, `${f}.spec.mjs`))], { stdio: 'inherit' });
process.exit(result.status ?? 1);
