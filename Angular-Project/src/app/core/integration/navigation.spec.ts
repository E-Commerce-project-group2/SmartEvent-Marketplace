// R-04: reads the real route and template files (run from Angular-Project, like core/auth/tests/routes.spec.ts).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const read = (p: string): string => readFileSync(`src/app/${p}`, 'utf8');

/** Every admin page template: the html files under features/admin, the inline templates of admin components and the header bell. */
function adminTemplates(): string[] {
  const files = (readdirSync('src/app/features/admin', { recursive: true }) as string[])
    .filter((f) => f.endsWith('.html') || f.endsWith('.component.ts')).map((f) => read(`features/admin/${f.replace(/\\/g, '/')}`));
  const integration = readdirSync('src/app/core/integration').filter((f) => f.startsWith('admin-') && f.endsWith('.component.ts'));
  // the notification bell in the dashboard header (Sara, NTF-03) is on every admin page and opens /dashboard/admin/notifications
  const bell = read('members/sara/notifications/notification-center.component.html');
  return [...files, ...integration.map((f) => read(`core/integration/${f}`)), bell];
}

/**
 * True when a template links to the admin route `r`: `../r` from an admin page or an absolute path. A bare `r` only resolves to
 * /dashboard/admin/r from admin home itself (`fromHome`), never from a nested admin page.
 */
const linksTo = (template: string, r: string, fromHome = false): boolean =>
  [`routerLink="../${r}"`, `routerLink="/dashboard/admin/${r}"`, `'/dashboard/admin/${r}'`, ...(fromHome ? [`routerLink="${r}"`] : [])].some((l) => template.includes(l));

test('R-04: every admin sidebar link opens an admin route, and every admin page route is reachable from the sidebar or an admin page', () => {
  const sidebar = read('layouts/sidebar/sidebar-links.ts'); // the role links moved out of sidebar.component.ts (ADM-01, DEL-03)
  const admin = sidebar.slice(sidebar.indexOf('admin: {'), sidebar.indexOf('company: {'));
  const links = [...admin.matchAll(/path: '\/dashboard\/admin\/?([^']*)'/g)].map((m) => m[1]!);
  const routes = [...read('features/admin/admin.module.ts').matchAll(/\{ path: '([^']*)'/g)].map((m) => m[1]!);
  for (const l of links) assert.ok(routes.includes(l), `sidebar link /dashboard/admin/${l} has a route`);
  // Intended entry point (Sara, ADM-01): Admin -> Manage Products -> Inventory Review
  assert.ok(links.includes('products'), 'Manage Products is in the admin sidebar');
  const products = read('features/admin/pages/admin-manage-products/admin-manage-products.component.html');
  assert.ok(linksTo(products, 'inventory-review'), 'Manage Products links to Inventory Review');
  assert.ok(routes.includes('inventory-review'), '/dashboard/admin/inventory-review is an admin route');
  const pages = adminTemplates();
  const home = read('features/admin/pages/admin-home/admin-home.component.html');
  for (const r of routes.filter((r) => r && !r.includes(':'))) {
    assert.ok(links.includes(r) || linksTo(home, r, true) || pages.some((t) => linksTo(t, r)), `admin route ${r} is linked`);
  }
});

test('R-04: Event Details section links use the Router (no full app reload through an internal href)', () => {
  const html = read('features/customer/events/pages/event-details/event-details.component.html');
  assert.doesNotMatch(html, /\[attr\.href\]="'\/events\//);
  // Tasks and Team were removed from Event Details by the coach; the three remaining section links are checked
  for (const s of ['event-budget', 'event-schedule', 'event-report']) {
    const link = html.split(/\r?\n/).find((l) => l.includes(`fragment="${s}"`)) ?? '';
    assert.ok(link.includes(`[routerLink]="['/events', event.id]"`) && link.includes(`scrollToSection('${s}')`), s);
    assert.ok(html.includes(`id="${s}"`), `section ${s} exists`);
  }
});
