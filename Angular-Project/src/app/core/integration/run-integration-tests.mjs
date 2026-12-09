// Tests for the integration layer (supplier quality, AI cart proposals, currency, signing, ...).
//   node src/app/core/integration/run-integration-tests.mjs      (from Angular-Project)
import { spawnSync } from 'node:child_process';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const dirs = ['src/app/core/integration', 'src/app/core/integration/disputes', 'src/app/core/integration/e-signature', 'src/app/core/i18n'];
const output = 'node_modules/.cache/integration-tests';
const specs = [];
for (const d of dirs) for (const f of await readdir(d)) if (f.endsWith('.spec.ts')) specs.push(`${d}/${f}`);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await build({
  entryPoints: specs,
  outdir: output,
  outbase: 'src/app/core',
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  tsconfig: 'tsconfig.json',
  logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...specs.map((f) => resolve(output, f.replace('src/app/core/', '').replace('.ts', '.mjs')))], { stdio: 'inherit' });
process.exit(result.status ?? 1);
