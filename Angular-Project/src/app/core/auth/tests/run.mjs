// Auth, user, company and authorization tests with Node's own runner (no extra packages). From Angular-Project:
//   node src/app/core/auth/tests/run.mjs          frontend unit tests (Firebase and the API are in-memory fakes, no network)
import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const here = 'src/app/core/auth/tests';
const out = 'node_modules/.cache/auth-tests';
const files = ['auth', 'lifecycle', 'auth-service', 'face-file', 'registration', 'wizard', 'flow', 'login', 'permissions', 'biometric', 'account', 'company-directory', 'notifications', 'routes'];

// Firebase and the real environment files are replaced by in-memory fakes: no network, no real account is ever touched.
const fakes = {
  name: 'test-fakes',
  setup(b) {
    b.onResolve({ filter: /^firebase\/(auth|app)$/ }, (a) => ({ path: resolve(here, 'fakes', `firebase-${a.path.split('/')[1]}.ts`) }));
    b.onResolve({ filter: /environments\/environment(\.[a-z]+)?$/ }, () => ({ path: resolve(here, 'fakes/environment.ts') }));
  },
};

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
  plugins: [fakes],
  external: ['@vladmandic/face-api'], // loaded on demand by the face login only; never needed by these tests
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map((f) => resolve(out, `${f}.spec.mjs`))], { stdio: 'inherit' });
process.exit(result.status ?? 1);
