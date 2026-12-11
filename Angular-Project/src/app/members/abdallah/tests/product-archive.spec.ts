import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { Injector } from '@angular/core';
import { of } from 'rxjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CompanyService } from '../../../core/data/company.service';
import { NotificationService } from '../../../core/data/notification.service';
import type { Product } from '../../../core/models/product.model';
import {
  archiveBlockedByRentals, archiveChanges, archiveError, archiveImpact, archiveMessage, countTransactions, deleteBlocker, restoreChanges, restoreError,
} from '../../../core/services/product-archive';
import { buildRecord, toDraft } from '../../../core/services/product-record';
import { filterProducts } from '../../../core/services/product-search';
import { buildProductStats, summarize, topRequested } from '../../../core/services/product-stats';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { toCartProduct } from '../products/cart-product';
import { chair, day, reservation } from './fixtures';

const archived = (changes: Partial<Product> = {}): Product => chair({ status: 'archived', isActive: false, archivedAt: '2026-12-09T10:00:00Z', ...changes });
const order = (status: string, productId: string, quantity: number) => ({ status, items: [{ productId, quantity }] });

// ---------- rules ----------
test('archive: draft, pending and published products can be archived; suspended and archived ones cannot', () => {
  for (const status of ['draft', 'pending', 'published'] as const) assert.equal(archiveError({ status }), null, status);
  assert.match(archiveError({ status: 'suspended' }) ?? '', /administrator suspended/);
  assert.match(archiveError({ status: 'archived' }) ?? '', /already archived/);
});

test('restore: only an archived product can be restored; a suspended one stays with the administrator', () => {
  assert.equal(restoreError({ status: 'archived' }), null);
  assert.match(restoreError({ status: 'suspended' }) ?? '', /Only the administrator/);
  for (const status of ['draft', 'pending', 'published'] as const) assert.match(restoreError({ status }) ?? '', /Only archived/, status);
});

test('archive and restore changes: archived is hidden and dated, restored is a draft, stock is never part of them', () => {
  assert.deepEqual(archiveChanges('2026-12-09T10:00:00Z'), { status: 'archived', isActive: false, archivedAt: '2026-12-09T10:00:00Z' });
  assert.deepEqual(restoreChanges(), { status: 'draft', isActive: true, archivedAt: null });
  for (const changes of [archiveChanges('x'), restoreChanges()]) assert.ok(!('stock' in changes) && !('quantity' in changes) && !('availableQuantity' in changes));
});

test('archive impact: counts the open orders and active rentals of this product only; nothing is cancelled', () => {
  const orders = [order('placed', '1', 2), order('confirmed', '1', 3), order('shipped', '1', 1), order('delivered', '1', 9), order('cancelled', '1', 9), order('placed', '2', 7)];
  const rentals = [reservation(day(1), day(3), 4, 'pending'), reservation(day(1), day(3), 2, 'approved'), reservation(day(-3), day(1), 1, 'delivered'),
    reservation(day(-9), day(-5), 1, 'overdue'), reservation(day(-9), day(-5), 5, 'returned'), reservation(day(1), day(3), 6, 'rejected'), reservation(day(1), day(3), 8, 'approved', '2')];
  assert.deepEqual(archiveImpact('1', orders, rentals), { openOrders: 3, openOrderUnits: 6, activeRentals: 4, activeRentalUnits: 8, pendingRentals: 1 });
  assert.deepEqual(archiveImpact('9', orders, rentals), { openOrders: 0, openOrderUnits: 0, activeRentals: 0, activeRentalUnits: 0, pendingRentals: 0 });
});

test('archive: a pending rental request holds the archive back, because it could no longer be approved afterwards', () => {
  const none = { openOrders: 0, openOrderUnits: 0, activeRentals: 0, activeRentalUnits: 0, pendingRentals: 0 };
  assert.equal(archiveBlockedByRentals(none), null);
  assert.match(archiveBlockedByRentals(null) ?? '', /could not be checked, so the product cannot be archived now/); // fails safely
  assert.equal(archiveBlockedByRentals({ ...none, activeRentals: 3, activeRentalUnits: 9 }), null); // approved and delivered ones carry on
  assert.match(archiveBlockedByRentals({ ...none, activeRentals: 2, pendingRentals: 2 }) ?? '', /2 rental requests are waiting for your answer\. Approve or reject them first/);
});

test('archive: one pending request reads "is" and "it"', () => {
  const one = { openOrders: 0, openOrderUnits: 0, activeRentals: 1, activeRentalUnits: 1, pendingRentals: 1 };
  assert.match(archiveBlockedByRentals(one) ?? '', /1 rental request is waiting for your answer\. Approve or reject it first/);
});

test('archive message: says what carries on, and says so when the counts could not be read', () => {
  assert.match(archiveMessage('Chair', { openOrders: 2, openOrderUnits: 5, activeRentals: 1, activeRentalUnits: 3, pendingRentals: 0 }), /2 open orders \(5 units\) and 1 active rental \(3 units\) will carry on as normal/);
  assert.doesNotMatch(archiveMessage('Chair', { openOrders: 0, openOrderUnits: 0, activeRentals: 0, activeRentalUnits: 0, pendingRentals: 0 }), /carry on/);
  assert.match(archiveMessage('Chair', null), /could not be checked/);
  assert.match(archiveMessage('Chair', null), /Nothing is deleted/);
});

test('delete: only a draft or an archived product without any history may be deleted', () => {
  const none = { orders: 0, rentals: 0, reviews: 0, comments: 0, packages: 0 };
  assert.equal(deleteBlocker({ status: 'draft' }, none), null);
  assert.equal(deleteBlocker({ status: 'archived' }, none), null); // PROD-10: archived products can now be deleted too, once clean
  for (const status of ['published', 'pending', 'suspended'] as const) assert.match(deleteBlocker({ status }, none) ?? '', /Only drafts and archived products can be deleted/, status);
});

test('delete: orders, rentals (even cancelled ones), reviews and comments each block it', () => {
  const none = { orders: 0, rentals: 0, reviews: 0, comments: 0 };
  assert.match(deleteBlocker({ status: 'draft' }, { ...none, orders: 1 }) ?? '', /1 order and 0 rentals/);
  assert.match(deleteBlocker({ status: 'draft' }, { ...none, rentals: 2 }) ?? '', /0 orders and 2 rentals/);
  assert.match(deleteBlocker({ status: 'draft' }, { ...none, reviews: 1 }) ?? '', /reviews or comments/);
  assert.match(deleteBlocker({ status: 'draft' }, { ...none, comments: 3 }) ?? '', /reviews or comments/);
  const history = countTransactions('1', [order('cancelled', '1', 1), order('placed', '2', 1)], [reservation(day(1), day(2), 1, 'rejected'), reservation(day(1), day(2), 1, 'approved', '2')]);
  assert.deepEqual(history, { orders: 1, rentals: 1 });
});

test('delete: fails safely when any source cannot be read', () => {
  const none = { orders: 0, rentals: 0, reviews: 0, comments: 0 };
  for (const key of ['orders', 'rentals', 'reviews', 'comments'] as const) assert.match(deleteBlocker({ status: 'draft' }, { ...none, [key]: null }) ?? '', /could not be checked/, key);
  assert.match(deleteBlocker({ status: 'draft' }, null) ?? '', /could not be checked/);
});

// ---------- the silent republish bug ----------
test('edit: saving an archived product keeps it archived, hidden and dated (it used to become published)', () => {
  const old = archived();
  const record = buildRecord(toDraft(old), '1', old);
  assert.equal(record['status'], 'archived');
  assert.equal(record['isActive'], false);
  assert.equal(record['archivedAt'], '2026-12-09T10:00:00Z');
});

test('edit: pending and suspended products keep their status; draft and published follow the form', () => {
  for (const status of ['pending', 'suspended'] as const) {
    const old = chair({ status });
    assert.equal(buildRecord({ ...toDraft(old), status: 'published' }, '1', old)['status'], status, status);
    assert.equal(buildRecord({ ...toDraft(old), status: 'published' }, '1', old)['isActive'], true, status);
  }
  const published = chair();
  assert.equal(buildRecord({ ...toDraft(published), status: 'draft' }, '1', published)['status'], 'draft');
  const draft = chair({ status: 'draft' });
  assert.equal(buildRecord({ ...toDraft(draft), status: 'published' }, '1', draft)['status'], 'published');
  assert.ok(!('archivedAt' in buildRecord(toDraft(published), '1', published)));
});

// ---------- ProductService.archive / restore (read again, then write) ----------
function productService(initial: Product) {
  const store = { row: structuredClone(initial) as Product, puts: [] as Record<string, unknown>[] };
  const http = {
    get: () => of(structuredClone(store.row)),
    put: (_url: string, body: Record<string, unknown>) => { store.puts.push(body); store.row = { ...store.row, ...body } as Product; return of(structuredClone(store.row)); },
  };
  const injector = Injector.create({ providers: [{ provide: HttpClient, useValue: http }, { provide: ProductService, useClass: ProductService, deps: [] }] });
  return { service: injector.get(ProductService), store };
}

test('ProductService.archive: hides the product and leaves stock, prices and everything else as they were', async () => {
  const { service, store } = productService(chair());
  const saved = await service.archive('1');
  assert.equal(saved.status, 'archived');
  assert.equal(saved.isActive, false);
  assert.ok(saved.archivedAt);
  assert.deepEqual(saved.stock, { forSale: 10, forRent: 10 });
  assert.deepEqual(Object.keys(store.puts[0]).sort(), ['archivedAt', 'isActive', 'status']);
});

test('ProductService.archive: a product the administrator suspended meanwhile is refused and nothing is written', async () => {
  const { service, store } = productService(chair({ status: 'suspended' }));
  await assert.rejects(service.archive('1'), /administrator suspended/);
  await assert.rejects(service.restore('1'), /Only the administrator/);
  assert.equal(store.puts.length, 0);
});

test('ProductService.restore: an archived product comes back as a draft, still hidden, with its stock', async () => {
  const { service, store } = productService(archived());
  const saved = await service.restore('1');
  assert.equal(saved.status, 'draft');
  assert.equal(saved.archivedAt, null);
  assert.deepEqual(saved.stock, { forSale: 10, forRent: 10 });
  assert.equal(filterProducts([saved]).length, 0);
  assert.equal(store.puts.length, 1);
});

test('ProductService.archive: archiving twice is refused', async () => {
  const { service } = productService(archived());
  await assert.rejects(service.archive('1'), /already archived/);
});

// ---------- not offered to customers ----------
test('archived products are not offered: search, cart hand-over and the public rules all leave them out', () => {
  assert.equal(filterProducts([archived()]).length, 0);
  assert.equal(filterProducts([archived()], { text: 'chair' }).length, 0);
  assert.equal(toCartProduct(archived()), null);
  assert.equal(filterProducts([chair()]).length, 1);
});

// ---------- history and statistics ----------
test('stats: an archived product keeps its history but is never flagged and never listed as most requested', () => {
  const live = chair({ id: '2', name: 'Table', stock: { forSale: 0, forRent: 0 }, quantity: 0, availableQuantity: 0 });
  const gone = archived({ stock: { forSale: 0, forRent: 0 }, quantity: 0, availableQuantity: 0 });
  const stats = buildProductStats([gone, live], [{ status: 'delivered', createdAt: '2026-12-01T10:00:00Z', items: [{ productId: '1', quantity: 5 }] }], []);
  const row = stats.find((r) => r.productId === '1')!;
  assert.equal(row.unitsSold, 5);
  assert.equal(row.archived, true);
  assert.equal(row.outOfStock, false);
  assert.equal(row.lowStock, false);
  assert.deepEqual(topRequested(stats).map((r) => r.productId), []);
  assert.equal(summarize(stats).outOfStock, 1); // only the live, empty table
});

// ---------- existing order and rental operations still work ----------
function stockService(product: Product) {
  const store = { product: structuredClone(product), alerts: 0 };
  const products = {
    getById: async () => structuredClone(store.product),
    update: async (_id: string, changes: Record<string, unknown>) => { store.product = { ...store.product, ...changes } as Product; return structuredClone(store.product); },
  };
  const injector = Injector.create({
    providers: [
      { provide: CompanyService, useValue: { getById: async () => ({ id: '1', ownerUserId: '5' }) } },
      { provide: NotificationService, useValue: { notifyUser: async () => { store.alerts++; return true; } } },
      { provide: ProductService, useValue: products },
      { provide: RentalService, useValue: { getByProduct: async () => [] } },
      { provide: StockService, useClass: StockService, deps: [] },
    ],
  });
  return { service: injector.get(StockService), store };
}

test('stock: confirming and cancelling orders on an archived product still moves its sale stock, and the status stays archived', async () => {
  const { service, store } = stockService(archived());
  await service.reduce('1', 'sale', 4);
  assert.deepEqual(store.product.stock, { forSale: 6, forRent: 10 });
  await service.restore('1', 'sale', 4);
  assert.deepEqual(store.product.stock, { forSale: 10, forRent: 10 });
  assert.equal(store.product.status, 'archived');
});

test('low stock: an archived product raises no alert when its stock runs down, a published one does', async () => {
  const gone = stockService(archived({ stock: { forSale: 4, forRent: 10 } }));
  await gone.service.reduce('1', 'sale', 3);
  assert.equal(gone.store.alerts, 0);
  const live = stockService(chair({ stock: { forSale: 4, forRent: 10 } }));
  await live.service.reduce('1', 'sale', 3);
  assert.equal(live.store.alerts, 1);
  assert.equal(gone.service.isLow(archived({ stock: { forSale: 0, forRent: 0 } })), false);
  assert.equal(live.service.isLow(chair({ stock: { forSale: 1, forRent: 10 } })), true);
});
