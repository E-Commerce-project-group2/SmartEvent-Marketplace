// node src/app/core/ai/tests/bench.mjs <label>: real-model timings, see bench.spec.ts
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
const out = 'node_modules/.cache/ai-tests/bench.mjs';
await build({
  entryPoints: ['src/app/core/ai/tests/bench.spec.ts'], outfile: out, bundle: true, platform: 'node', format: 'esm', tsconfig: 'tsconfig.json', logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
process.exit(spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
