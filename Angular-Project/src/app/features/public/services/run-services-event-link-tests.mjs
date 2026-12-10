import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-service-event-link-tests';
await mkdir(output, { recursive: true });
await build({
  entryPoints: ['src/app/features/public/services/services-event-links.spec.ts'],
  outfile: `${output}/services-event-links.spec.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const result = spawnSync(process.execPath, ['--test', resolve(output, 'services-event-links.spec.mjs')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
