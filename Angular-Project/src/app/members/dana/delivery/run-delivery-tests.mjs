import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-delivery-tests';
await mkdir(output, { recursive: true });
await build({
  entryPoints: ['src/app/members/dana/delivery/delivery-rules.spec.ts'],
  outfile: `${output}/delivery-rules.spec.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const result = spawnSync(process.execPath, ['--test', resolve(output, 'delivery-rules.spec.mjs')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
