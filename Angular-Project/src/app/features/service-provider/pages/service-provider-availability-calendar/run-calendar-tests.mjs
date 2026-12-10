import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const output = 'node_modules/.cache/dana-calendar-tests';
await mkdir(output, { recursive: true });
await build({
  entryPoints: ['src/app/features/service-provider/pages/service-provider-availability-calendar/calendar-scope.spec.ts'],
  outfile: `${output}/calendar-scope.spec.mjs`, bundle: true, platform: 'node', format: 'esm', logLevel: 'warning',
});
const result = spawnSync(process.execPath, ['--test', resolve(output, 'calendar-scope.spec.mjs')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
