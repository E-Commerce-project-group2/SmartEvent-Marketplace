import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-booking-availability';
const specs = ['booking-availability-rules', 'service-package-rules', 'service-category-forms', 'booking-reschedule-rules', 'booking-execution-rules', 'service-portfolio-rules', 'service-price-evidence'];
await mkdir(output, { recursive: true });
await build({
  entryPoints: specs.map((name) => `src/app/core/services/${name}.spec.ts`),
  outdir: output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  logLevel: 'warning',
});
const testFiles = specs.map((name) => resolve(output, `${name}.spec.mjs`));
const result = spawnSync(process.execPath, ['--test', ...testFiles], { stdio: 'inherit' });
process.exit(result.status ?? 1);
