import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

// Compile the owned files in memory so these tests can run without Angular DI or MockAPI.
const customer = new URL('../', import.meta.url);
class HttpErrorResponse extends Error {}
const decorators = { Injectable: () => () => {}, Component: () => () => {} };
const localDependencies = new Set(['rental-estimate', 'rental-return-settlement', 'checkout-events', 'master-order.service', 'equipment-calendar', 'availability-periods', 'rental-lifecycle']);

function load(sourceUrl) {
  const filename = fileURLToPath(sourceUrl);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true,
    },
  });
  const module = { exports: {} };
  function resolveImport(specifier) {
    if (specifier === '@angular/core') return decorators;
    if (specifier === '@angular/common/http') return { HttpErrorResponse };
    if (specifier === 'rxjs') return { firstValueFrom: request => request };
    const name = specifier.split('/').at(-1);
    if (localDependencies.has(name)) return load(new URL(specifier + '.ts', sourceUrl));
    // Angular service dependencies are passed to each class as test doubles.
    return {};
  }
  new Function('require', 'module', 'exports', outputText)(resolveImport, module, module.exports);
  return module.exports;
}

const { calculateReturnSettlement, carrierReturnDates } = load(new URL('rentals/rental-return-settlement.ts', customer));
const { RentalOrderDetailsComponent } = load(new URL(
  'rentals/pages/rental-order-details/rental-order-details.component.ts', customer,
));
const { RentalService } = load(new URL('rentals/rental.service.ts', customer));
const { OrderShipmentService } = load(new URL('cart/order-shipment.service.ts', customer));
const { MasterOrderService } = load(new URL('cart/master-order.service.ts', customer));
const { CartCheckoutService } = load(new URL('cart/cart-checkout.service.ts', customer));

test('charges the approved rental and holds the deposit once', async () => {
  const rentalService = Object.create(RentalService.prototype);
  rentalService.auth = { user: () => ({ id: 'customer-1', role: 'customer' }) };
  rentalService.url = 'test-rentals';
  let rental = {
    id: 'rental-1', customerId: 'customer-1', status: 'pending',
    period: { startDate: '2099-01-01' },
    pricing: { total: 47, deposit: 30, currency: 'JOD', depositStatus: null },
  };
  let writes = 0;
  rentalService.getById = async () => rental;
  rentalService.http = {
    put: async (_url, patch) => {
      writes++;
      rental = { ...rental, ...patch };
      return rental;
    },
  };

  await assert.rejects(rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet'), /not awaiting payment/);
  assert.equal(writes, 0);
  rental.status = 'approved';
  const saved = await rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet');
  assert.equal(saved.payment.amount, 47);
  assert.equal(saved.pricing.depositStatus, 'held');
  assert.equal((await rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet')).payment.transactionRef, saved.payment.transactionRef);
  assert.equal(writes, 1);
});

test('uses customer handover rather than carrier arrival for rental return fees', () => {
  const rental = rentalRecord();
  const onTime = carrierReturnDates(rental, {
    pickedUpAt: '2099-01-04T12:00:00Z',
    deliveredAt: '2099-01-05T12:00:00Z',
  });
  assert.equal(onTime.actualReturnDate, '2099-01-05');
  assert.equal(calculateReturnSettlement(rental, onTime.settlementDate, 0).lateFee, 0);

  const late = { pickedUpAt: '2099-01-06T12:00:00Z', deliveredAt: '2099-01-07T12:00:00Z' };
  assert.equal(calculateReturnSettlement(rental, carrierReturnDates(rental, late).settlementDate, 0).lateFee, 8);
  const scheduledLate = carrierReturnDates(rental, { ...late, scheduledPickupAt: '2099-01-06T10:00:00Z' });
  assert.equal(calculateReturnSettlement(rental, scheduledLate.settlementDate, 0).lateFee, 0);
  assert.equal(carrierReturnDates(rental, { deliveredAt: late.deliveredAt }).settlementDate, '2099-01-04');
});

function rentalRecord() {
  return {
    status: 'approved',
    productId: 'product-1',
    companyId: 'company-1',
    quantity: 2,
    period: { startDate: '2099-01-01', endDate: '2099-01-04' },
    delivery: { returnDate: '2099-01-04' },
    pricing: { deposit: 30, depositStatus: 'held', lateFeePerDay: 4 },
    payment: { provider: 'mock', status: 'paid', amount: 55 },
  };
}

test('returns the full held deposit for an on-time return without damage', () => {
  const result = calculateReturnSettlement(rentalRecord(), '2099-01-04', 0);
  assert.equal(result.depositRefund, 30);
  assert.equal(result.depositDeducted, 0);
  assert.equal(result.balanceDue, 0);
});

test('deducts late and damage charges from the held deposit', () => {
  const result = calculateReturnSettlement(rentalRecord(), '2099-01-06', 10);
  assert.equal(result.lateFee, 8);
  assert.equal(result.depositDeducted, 18);
  assert.equal(result.depositRefund, 12);
});

test('quotes only the extra days and clears the quote when stock is unavailable', async () => {
  let reservations = [];
  const rentals = {
    getRentalProduct: async () => ({
      companyId: 'company-1',
      status: 'published',
      offerType: 'rent',
      stock: { forRent: 3 },
      rental: { dailyPrice: 2, maxDays: 10 },
    }),
    getByProduct: async () => reservations,
  };
  const details = new RentalOrderDetailsComponent(null, null, rentals, null);
  details.rental = rentalRecord();

  details.changeExtensionDate('2099-01-06');
  await details.previewExtension();
  assert.equal(details.extensionPrice, 8);
  assert.equal(details.rental.period.endDate, '2099-01-04');

  reservations = [{
    status: 'approved',
    quantity: 2,
    period: { startDate: '2099-01-05', endDate: '2099-01-06' },
  }];
  await details.previewExtension();
  assert.equal(details.extensionPrice, null);
  assert.match(details.extensionMessage, /unavailable/);

  details.changeExtensionDate('2099-01-12');
  await details.previewExtension();
  assert.match(details.extensionMessage, /maximum rental period/);
});

async function verifyCheckoutRetries(purchaseIds) {
  const customerId = 'customer-1';
  const auth = { user: () => ({ id: customerId, role: 'customer' }) };
  const companies = { listPublic: async () => [...purchaseIds, '3'].map(id => ({ id })) };
  const address = { id: 'address-1' };
  let items = purchaseIds.map(id => ({ lineId: id, productId: id, quantity: 1, mode: 'buy' }));
  items.push({
    lineId: '3', productId: '3', quantity: 2, mode: 'rent',
    rental: { startDate: '2099-01-01', endDate: '2099-01-04' },
  });
  const orders = [];
  const rentals = [];
  const masterRecords = [];
  let failSecondWrite = true;
  let loseMasterResponse = true;
  const masterOrders = new MasterOrderService({
    get: async () => masterRecords,
    post: async (_url, order) => {
      const saved = { ...order, id: 'master-1' };
      masterRecords.push(saved);
      if (loseMasterResponse) {
        loseMasterResponse = false;
        throw new Error('Simulated lost master response');
      }
      return saved;
    },
  }, auth);
  const carts = {
    open: async () => ({ items }),
    get: async () => ({ items }),
    remove: async (_customerId, lineId) => { items = items.filter(item => item.lineId !== lineId); },
    // Same as CartService.serviceLines: this cart has equipment lines only (no `services`), so there is nothing to request.
    serviceLines: cart => (cart?.services ?? []),
  };
  const products = {
    getById: async id => ({
      id, companyId: id, status: 'published', isActive: true, name: id, images: [],
      stock: { forSale: 2, forRent: 4 }, sale: { price: 10 },
      rental: { dailyPrice: 2, minDays: 1, maxDays: 10, deposit: 30, deliveryFee: 5 },
    }),
  };
  const users = { getById: async () => ({ addresses: [address] }) };
  const orderService = {
    confirmPaidPurchase: async order => { order.status = 'confirmed'; return order; },
    getByCustomer: async () => orders,
    create: async order => {
      if (order.companyId === '2' && failSecondWrite) {
        failSecondWrite = false;
        throw new Error('Simulated write failure');
      }
      const savedOrder = { ...order, id: order.companyId };
      orders.push(savedOrder);
      return savedOrder;
    },
  };
  const draftStore = new Map();
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: key => draftStore.get(key) ?? null,
      setItem: (key, value) => draftStore.set(key, value),
    },
  });

  try {
    const checkout = new CartCheckoutService(carts, products, users, orderService, {
      getByCustomer: async () => rentals,
      getByProduct: async () => rentals,
      create: async rental => {
        if (failSecondWrite) {
          failSecondWrite = false;
          throw new Error('Simulated write failure');
        }
        rentals.push({ ...rental, id: 'rental-1' });
      },
    }, {}, masterOrders, {}, auth, companies);
    const quote = await checkout.quote(customerId);
    const id = checkout.start(customerId, address, quote);
    await assert.rejects(checkout.pay(checkout.get(id, customerId), 'card'), /Simulated write failure/);
    assert.equal(orders.length, 1);
    assert.equal(items.length, purchaseIds.length + 1);
    assert.equal(masterRecords.length, 0);

    await assert.rejects(checkout.pay(checkout.get(id, customerId), 'card'), /Simulated lost master response/);
    assert.equal(items.length, purchaseIds.length + 1);

    assert.equal(await checkout.pay(checkout.get(id, customerId), 'card'), '1');
    assert.equal(await checkout.pay(checkout.get(id, customerId), 'card'), '1');
    assert.deepEqual(orders.map(order => order.companyId).sort(), purchaseIds);
    assert.equal(rentals.length, 1);
    assert.equal(masterRecords.length, 1);
    const master = await masterOrders.getByCheckoutId(id, customerId);
    assert.equal(master.id, 'master-1');
    assert.ok([...orders, ...rentals].every(record => record.checkoutId === master.checkoutId));
    assert.ok(orders.every(record => record.status === 'confirmed' && record.payment.transactionRef === 'MOCK-' + id));
    assert.equal(rentals[0].status, 'pending');
    assert.equal(rentals[0].payment, undefined);
    assert.equal(rentals[0].pricing.depositStatus, null);
    assert.equal(master.totals.total, purchaseIds.length * 10);
    assert.equal(master.totals.deposit, 0);
    assert.equal(items.length, 0);
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'sessionStorage', oldStorage);
    else delete globalThis.sessionStorage;
  }
}

test('links purchase and rental records to one master order across checkout retries', async () => {
  await verifyCheckoutRetries(['1', '2']);
});

test('creates one purchase and one rental under the same master order across retries', async () => {
  await verifyCheckoutRetries(['1']);
});

test('matches sale deliveries and both rental legs by the supplier and exact record ID', async () => {
  const shipment = { recordType: 'shipment', status: 'pending', supplierCompanyId: 1 };
  const rows = [
    { ...shipment, id: 'sale', orderId: 8, legType: 'delivery' },
    { ...shipment, id: 'outbound', rentalId: '11', legType: 'delivery' },
    { ...shipment, id: 'return', rentalId: 11, legType: 'return' },
    { ...shipment, id: 'ambiguous', orderId: 8, rentalId: 11, legType: 'delivery' },
    { ...shipment, id: 'different-company', supplierCompanyId: 2, orderId: 8, legType: 'delivery' },
    { ...shipment, id: 'contract', recordType: 'contract', orderId: 8, legType: 'delivery' },
  ];
  let params;
  let requests = 0;
  const service = new OrderShipmentService({
    get: async (_url, options) => {
      requests++;
      params = options.params;
      return rows;
    },
  }, { user: () => ({ id: 'seller', role: 'company', companyId: '1' }) });

  assert.deepEqual((await service.getLinked('order', '8', '1')).map(row => row.id), ['sale']);
  assert.deepEqual(params, { recordType: 'shipment', supplierCompanyId: '1', orderId: '8' });
  assert.deepEqual((await service.getLinked('rental', '11', '1')).map(row => row.id), ['outbound', 'return']);
  assert.deepEqual(params, { recordType: 'shipment', supplierCompanyId: '1', rentalId: '11' });
  assert.deepEqual(await service.getLinked('order', '8', '2'), []);
  assert.equal(requests, 2);
});
