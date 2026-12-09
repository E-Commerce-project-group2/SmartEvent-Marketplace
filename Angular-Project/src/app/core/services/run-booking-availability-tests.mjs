import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-booking-availability';
await mkdir(output, { recursive: true });
await build({
  entryPoints: ['src/app/core/services/booking-availability-rules.spec.ts'],
  outfile: `${output}/booking-availability-rules.spec.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const testFile = resolve(output, 'booking-availability-rules.spec.mjs');
const result = spawnSync(process.execPath, ['--test', testFile], { stdio: 'inherit' });
process.exit(result.status ?? 1);
