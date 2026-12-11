import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-api-tests';
await mkdir(output, { recursive: true });
await build({
  entryPoints: ['src/app/members/dana/dana-mock-api.spec.ts'],
  outfile: `${output}/dana-mock-api.spec.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const result = spawnSync(process.execPath, ['--test', resolve(output, 'dana-mock-api.spec.mjs')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
