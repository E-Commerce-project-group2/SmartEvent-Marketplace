// R-04: reads the real route and template files (run from Angular-Project, like core/auth/tests/routes.spec.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p: string): string => readFileSync(`src/app/${p}`, 'utf8');

test('R-04: every admin sidebar link opens an admin route, and every admin page route is reachable from the sidebar or admin home', () => {
  const sidebar = read('layouts/sidebar/sidebar.component.ts');
  const admin = sidebar.slice(sidebar.indexOf('admin: {'), sidebar.indexOf('company: {'));
  const links = [...admin.matchAll(/path: '\/dashboard\/admin\/?([^']*)'/g)].map((m) => m[1]!);
  const routes = [...read('features/admin/admin.module.ts').matchAll(/\{ path: '([^']*)'/g)].map((m) => m[1]!);
  for (const l of links) assert.ok(routes.includes(l), `sidebar link /dashboard/admin/${l} has a route`);
  assert.ok(links.includes('inventory-review'));
  const home = read('features/admin/pages/admin-home/admin-home.component.html');
  for (const r of routes.filter((r) => r && !r.includes(':'))) {
    assert.ok(links.includes(r) || home.includes(`routerLink="${r}"`), `admin route ${r} is linked`);
  }
});

test('R-04: Event Details section links use the Router (no full app reload through an internal href)', () => {
  const html = read('features/customer/events/pages/event-details/event-details.component.html');
  assert.doesNotMatch(html, /\[attr\.href\]="'\/events\//);
  for (const s of ['event-budget', 'event-schedule', 'event-tasks', 'event-team', 'event-report']) {
    const link = html.split(/\r?\n/).find((l) => l.includes(`fragment="${s}"`)) ?? '';
    assert.ok(link.includes(`[routerLink]="['/events', event.id]"`) && link.includes(`scrollToSection('${s}')`), s);
    assert.ok(html.includes(`id="${s}"`), `section ${s} exists`);
  }
});
