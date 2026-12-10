import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buildRecord, emptyDraft, validateDraft } from '../../../core/services/product-record';
import type { Product } from '../../../core/models/product.model';
import { ofApprovedCompanies, filterProducts } from '../../../core/services/product-search';

/**
 * Isolated HTTP end-to-end reproduction of "create a product, reload, see it in the marketplace" (the team's
 * reported question). The server here is a disposable, in-process stand-in for the live products MockAPI, built
 * from scratch for this test and torn down at the end: nothing on the real mockapi.io project is read or written.
 * It still exercises a real HTTP round trip (a real socket, a real POST then GET) with the exact body
 * ProductService.create() sends, so this is a genuine create -> reload -> visible check, not a pure function call.
 */

interface StubRow extends Record<string, unknown> { id: string }

function startStubProductsApi(seed: StubRow[]): Promise<{ url: string; close: () => Promise<void> }> {
  const rows: StubRow[] = [...seed];
  let nextId = seed.length + 1;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'GET') {
        res.end(JSON.stringify(rows));
        return;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
        const now = new Date().toISOString();
        const row: StubRow = { ...body, id: String(nextId++), createdAt: now, updatedAt: now };
        rows.push(row);
        res.statusCode = 201;
        res.end(JSON.stringify(row));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

test('isolated e2e: a product created through the real form pipeline appears after a reload, over real HTTP', async () => {
  const seedCompany = { id: 'c1' };
  const stub = await startStubProductsApi([]);
  try {
    // 1) build exactly what Add Product would send for a sale-only company
    const draft = { ...emptyDraft(), name: 'E2E Test Folding Chair', description: 'A sturdy folding chair for events', categoryId: '8', offerType: 'sale' as const, salePrice: 9.5, stockForSale: 15 };
    assert.deepEqual(validateDraft(draft, 'sale'), {});
    const record = buildRecord(draft, seedCompany.id);

    // 2) real POST over a real socket, the same shape ProductService.create() sends
    const posted = await fetch(`${stub.url}/products`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record) });
    assert.equal(posted.status, 201);
    const created = (await posted.json()) as Product;
    assert.ok(created.id, 'the stub assigned an id, like the real MockAPI would');

    // 3) "reload the marketplace": a fresh GET, then the real visibility pipeline a page load runs
    const reloaded = await fetch(`${stub.url}/products`);
    const all = (await reloaded.json()) as Product[];
    assert.equal(all.length, 1);
    const publicProducts = ofApprovedCompanies(all, new Set([seedCompany.id]));
    const visible = filterProducts(publicProducts);
    assert.deepEqual(visible.map((p) => p.name), ['E2E Test Folding Chair']);
    assert.equal(visible[0].sale?.price, 9.5);
    assert.equal(visible[0].stock.forSale, 15);
  } finally {
    await stub.close();
  }
});

test('isolated e2e: the same product is correctly absent once its company is not approved', async () => {
  const stub = await startStubProductsApi([]);
  try {
    const draft = { ...emptyDraft(), name: 'E2E Hidden Case', description: 'A product of an unapproved company', categoryId: '8', offerType: 'rent' as const, dailyPrice: 4, stockForRent: 5 };
    const record = buildRecord(draft, 'unapproved-co');
    await fetch(`${stub.url}/products`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record) });
    const all = (await (await fetch(`${stub.url}/products`)).json()) as Product[];
    const publicProducts = ofApprovedCompanies(all, new Set(['some-other-approved-company']));
    assert.deepEqual(publicProducts, []);
  } finally {
    await stub.close();
  }
});
