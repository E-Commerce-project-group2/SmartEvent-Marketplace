// INT-01: the route table of the pages Tariq owns. Reads the real route files, so a route added later without a guard fails here.
// Guards only hide pages in the browser; they are not server-side security (docs/AUTHORIZATION.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string): string => readFileSync(`src/app/${p}`, 'utf8');
const routeLines = (file: string): string[] => read(file).split('\n').filter((l) => /^\s*\{ path:/.test(l));

test('dashboards: every business or admin area has its own role guard, and the dashboards add no route outside them', () => {
  const src = read('app-routing.module.ts');
  assert.match(src, /path: 'company', canActivate: \[roleGuard\(\['company'\]\)\]/);
  assert.match(src, /path: 'service-provider', canActivate: \[roleGuard\(\['service_provider'\]\)\]/);
  assert.match(src, /path: 'admin', canActivate: \[roleGuard\(\['admin'\]\)\]/);
  const dashboard = src.slice(src.indexOf("path: 'dashboard'"), src.indexOf("path: ''"));
  assert.equal((dashboard.match(/path: '/g) ?? []).length, 4); // dashboard + the three guarded areas
});

test('account pages need a signed-in, verified account', () => {
  for (const l of routeLines('features/customer/account/account.module.ts')) assert.match(l, /canActivate: \[authGuard\]/, l);
});

test('AI pages need a signed-in account', () => {
  for (const l of routeLines('features/ai/ai.module.ts')) assert.match(l, /canActivate: \[authGuard\]/, l);
});

test('auth pages: only the account-specific ones are guarded; the public ones never are', () => {
  const guarded = routeLines('features/public/auth/auth.module.ts').filter((l) => /canActivate/.test(l)).map((l) => /path: '([^']+)'/.exec(l)![1]);
  assert.deepEqual(guarded.sort(), ['enroll', 'pending', 'verify-email']);
});

test('public company pages are unguarded, and the Delivery directory comes before the :id profile route', () => {
  const lines = routeLines('features/public/companies/companies.module.ts');
  assert.ok(lines.every((l) => !/canActivate/.test(l)));
  const order = lines.map((l) => /path: '([^']*)'/.exec(l)![1]);
  assert.ok(order.indexOf('delivery-partners') < order.indexOf(':id'));
});

test('unknown paths fall back to the home page instead of a blank screen', () => {
  assert.match(read('app-routing.module.ts'), /path: '\*\*', redirectTo: ''/);
});
