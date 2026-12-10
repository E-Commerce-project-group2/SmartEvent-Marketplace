import '@angular/compiler';
import { Injector } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import { CompanyService } from '../../../core/data/company.service';
import { NotificationService } from '../../../core/data/notification.service';
import type { Product } from '../../../core/models/product.model';
import { chair, day, reservation } from './fixtures';

/** StockService with an in-memory product and a list of rentals instead of MockAPI. */
function setup(product: Product, rentals: ReturnType<typeof reservation>[] | Error = [], options: { owner?: string | null; notifyFails?: boolean } = {}) {
  const store = { product: structuredClone(product), writes: 0, alerts: [] as unknown[][] };
  const products = {
    getById: async (id: string) => (id === store.product.id ? structuredClone(store.product) : null),
    update: async (_id: string, changes: Record<string, unknown>) => { store.writes++; store.product = { ...store.product, ...changes } as Product; return structuredClone(store.product); },
  };
  const rentalsApi = { getByProduct: async () => { if (rentals instanceof Error) throw rentals; return rentals; } };
  const companies = { getById: async () => (options.owner === null ? { id: '1' } : { id: '1', ownerUserId: options.owner ?? '5' }) };
  const notifications = { notifyUser: async (...args: unknown[]) => { if (options.notifyFails) throw new Error('notifications are down'); store.alerts.push(args); return true; } };
  const injector = Injector.create({
    providers: [
      { provide: CompanyService, useValue: companies },
      { provide: NotificationService, useValue: notifications },
      { provide: ProductService, useValue: products },
      { provide: RentalService, useValue: rentalsApi },
      { provide: StockService, useClass: StockService, deps: [] },
    ],
  });
  return { service: injector.get(StockService), store };
}

test('StockService.reduce: confirming an order for all 10 chairs works, the 11th unit is refused and nothing is written', async () => {
  const { service, store } = setup(chair());
  await service.reduce('1', 'sale', 10);
  assert.deepEqual(store.product.stock, { forSale: 0, forRent: 10 });
  assert.equal(store.writes, 1);
  await assert.rejects(service.reduce('1', 'sale', 1), /not enough units in sale stock/);
  assert.equal(store.writes, 1);
});

test('StockService: sale and rental stock stay separate, and the flat fields follow', async () => {
  const { service, store } = setup(chair());
  await service.reduce('1', 'sale', 4);
  assert.deepEqual([store.product.stock.forSale, store.product.stock.forRent, store.product.quantity, store.product.availableQuantity], [6, 10, 16, 16]);
  await service.restore('1', 'sale', 4);
  assert.deepEqual([store.product.stock.forSale, store.product.stock.forRent, store.product.quantity, store.product.availableQuantity], [10, 10, 20, 20]);
});

test('StockService: a product that no longer exists is reported', async () => {
  const { service } = setup(chair());
  await assert.rejects(service.reduce('404', 'sale', 1), /no longer exists/);
});

test('StockService.set: rental stock cannot drop below what active rentals need, and nothing is written', async () => {
  const { service, store } = setup(chair(), [reservation(day(2), day(6), 7, 'approved')]);
  await assert.rejects(service.set('1', 10, 6), /cannot go below 7/);
  assert.equal(store.writes, 0);
  await service.set('1', 10, 7); // exactly what the rentals need
  assert.equal(store.writes, 1);
  assert.deepEqual(store.product.stock, { forSale: 10, forRent: 7 });
  assert.equal(store.product.quantity, 17);
});

test('StockService.set: stale inventory form does not overwrite a newer stock count', async () => {
  const { service, store } = setup(chair());
  await service.set('1', 8, 10);
  await assert.rejects(service.set('1', 7, 10, { byUserId: 'owner', reason: 'Counted again', requestId: 'count-2', expectedStock: { forSale: 10, forRent: 10 } }), /Stock changed/);
  assert.equal(store.writes, 1);
  assert.equal(store.product.stock.forSale, 8);
});

test('StockService.set: raising stock or lowering sale stock never needs the rentals', async () => {
  const { service, store } = setup(chair(), new Error('rentals are down'));
  await service.set('1', 2, 12);
  assert.deepEqual(store.product.stock, { forSale: 2, forRent: 12 });
});

test('StockService.set: if the rentals cannot be read, lowering rental stock is refused (fails closed)', async () => {
  const { service, store } = setup(chair(), new Error('rentals are down'));
  await assert.rejects(service.set('1', 10, 5), /could not be checked/);
  assert.equal(store.writes, 0);
});

test('StockService.set: Banquet Chair 10 + 10 gives quantity 20', async () => {
  const { service, store } = setup(chair({ stock: { forSale: 10, forRent: 0 }, quantity: 10, availableQuantity: 10 }));
  await service.set('1', 10, 10);
  assert.deepEqual([store.product.stock, store.product.quantity, store.product.availableQuantity, store.product.isAvailable], [{ forSale: 10, forRent: 10 }, 20, 20, true]);
});

test('StockService.isLow: each pool is judged on its own', () => {
  const { service } = setup(chair());
  assert.equal(service.isLow(chair()), false);
  assert.equal(service.isLow(chair({ stock: { forSale: 10, forRent: 3 } })), true);
  assert.equal(service.isLow(chair({ sale: null, stock: { forSale: 0, forRent: 10 } })), false); // sale pool is not offered
});

// ---------- INV-03: low-stock alerts ----------

test('low stock: confirming an order that takes sale stock from 5 to 3 alerts the company owner once', async () => {
  const { service, store } = setup(chair({ stock: { forSale: 5, forRent: 10 }, quantity: 15, availableQuantity: 15 }));
  await service.reduce('1', 'sale', 2);
  assert.equal(store.alerts.length, 1);
  const [userId, type, title, message, link, ref] = store.alerts[0]!;
  assert.deepEqual([userId, type, title, link], ['5', 'low_stock', 'Low stock', '/dashboard/company/inventory']);
  assert.equal(message, 'Banquet Chair has 3 available for sale.');
  assert.deepEqual(ref, { type: 'product', refId: '1' });
});

test('low stock: no repeat alert while stock stays low, one more when it runs out', async () => {
  const { service, store } = setup(chair({ stock: { forSale: 5, forRent: 10 }, quantity: 15, availableQuantity: 15 }));
  await service.reduce('1', 'sale', 2); // 5 -> 3: alert
  await service.reduce('1', 'sale', 1); // 3 -> 2: still low, no alert
  assert.equal(store.alerts.length, 1);
  await service.reduce('1', 'sale', 2); // 2 -> 0: out of stock
  assert.equal(store.alerts.length, 2);
  assert.equal(store.alerts[1]![3], 'Banquet Chair has 0 available for sale.');
});

test('low stock: plenty of stock, giving units back, and the other pool never alert', async () => {
  const { service, store } = setup(chair());
  await service.reduce('1', 'sale', 5); // 10 -> 5
  await service.restore('1', 'sale', 3);
  assert.equal(store.alerts.length, 0);
  await service.set('1', 8, 10); // raising
  assert.equal(store.alerts.length, 0);
  await service.set('1', 8, 2); // rental pool 10 -> 2 is low: its own alert
  assert.equal(store.alerts.length, 1);
  assert.equal(store.alerts[0]![3], 'Banquet Chair has 2 available for rent.');
});

test('low stock: a failing or unreachable notification never blocks the stock change', async () => {
  const failing = setup(chair({ stock: { forSale: 4, forRent: 10 }, quantity: 14, availableQuantity: 14 }), [], { notifyFails: true });
  await failing.service.reduce('1', 'sale', 2);
  assert.equal(failing.store.product.stock.forSale, 2);
  const noOwner = setup(chair({ stock: { forSale: 4, forRent: 10 }, quantity: 14, availableQuantity: 14 }), [], { owner: null });
  await noOwner.service.reduce('1', 'sale', 2);
  assert.equal(noOwner.store.alerts.length, 0);
  assert.equal(noOwner.store.product.stock.forSale, 2);
});
