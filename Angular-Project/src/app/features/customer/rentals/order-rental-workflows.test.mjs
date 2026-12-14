import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

// Compile the owned files in memory so these tests can run without Angular DI or MockAPI.
const customer = new URL('../', import.meta.url);
class HttpErrorResponse extends Error {}
const decorators = { Injectable: () => () => {}, Component: () => () => {} };
const localDependencies = new Set(['rental-estimate', 'rental-return-settlement', 'checkout-events', 'master-order.service', 'equipment-calendar', 'availability-periods', 'rental-lifecycle', 'rental-agreement', 'quote-fulfillment', 'mock-refund', 'delivery-rules']);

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

const { calculateReturnSettlement } = load(new URL('rentals/rental-return-settlement.ts', customer));
const { RentalOrderDetailsComponent } = load(new URL(
  'rentals/pages/rental-order-details/rental-order-details.component.ts', customer,
));
const { RentalService } = load(new URL('rentals/rental.service.ts', customer));
const { OrderShipmentService } = load(new URL('cart/order-shipment.service.ts', customer));
const { MasterOrderService } = load(new URL('cart/master-order.service.ts', customer));
const { CartCheckoutService } = load(new URL('cart/cart-checkout.service.ts', customer));
const { OrderService } = load(new URL('cart/order.service.ts', customer));
const { DeliveryApiService } = load(new URL('../../members/dana/delivery/delivery-api.service.ts', customer));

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
  await assert.rejects(rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet'), /Sign the rental agreement/);
  assert.equal(writes, 0);
  rental.agreement = { signedByUserId: 'customer-1', consent: true };
  const saved = await rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet');
  assert.equal(saved.payment.amount, 47);
  assert.equal(saved.pricing.depositStatus, 'held');
  assert.equal((await rentalService.payApprovedRental(rental.id, 'customer-1', 'wallet')).payment.transactionRef, saved.payment.transactionRef);
  assert.equal(writes, 1);
});

test('carrier delivery updates a paid rental once and leaves return inspection to the supplier', async () => {
  const service = Object.create(RentalService.prototype);
  service.auth = { user: () => ({ id: 'carrier-user', companyId: 'carrier-1', role: 'service_provider' }) };
  service.url = 'test-rentals';
  service.alerts = { rentalChanged: () => {} };
  let rental = { id: 'r1', companyId: 'supplier-1', customerId: 'c1', status: 'approved',
    payment: { status: 'paid' }, delivery: { method: 'delivery' }, statusHistory: [] };
  let writes = 0;
  service.http = {
    get: async () => rental,
    put: async (_url, patch) => { writes++; return rental = { ...rental, ...patch }; },
  };
  const shipment = { rentalId: 'r1', sourceType: 'rental', customerId: 'c1', supplierCompanyId: 'supplier-1',
    deliveryProviderCompanyId: 'carrier-1', legType: 'delivery', status: 'delivered', deliveredAt: '2026-12-13T09:00:00Z' };
  await service.syncCarrierDelivery({ ...shipment, legType: 'return' });
  await service.syncCarrierDelivery({ ...shipment, deliveryProviderCompanyId: 'another-carrier' });
  assert.equal(writes, 0);
  await service.syncCarrierDelivery(shipment);
  await service.syncCarrierDelivery(shipment);
  assert.equal(rental.status, 'delivered');
  assert.equal(rental.statusHistory[0].at, shipment.deliveredAt);
  assert.equal(writes, 1);
});

test('equipment handoffs wait for the correct party on sales and both rental legs', async () => {
  const company = { id: 'supplier-user', role: 'company', companyId: 'supplier' };
  const customer = { id: 'buyer', role: 'customer' };
  const carrier = { id: 'carrier-user', role: 'service_provider', companyId: 'carrier' };
  const physicalTime = '2026-12-03T09:00:00Z';
  const point = { name: 'Handoff location', phone: '0791234567', address: 'Main Street', city: 'Amman' };

  for (const [sourceType, legType, pickupActor, receiptActor] of [
    ['order', 'delivery', company, customer],
    ['rental', 'delivery', company, customer],
    ['rental', 'return', customer, company],
  ]) {
    const isSale = sourceType === 'order';
    let shipment = {
      id: 'shipment', recordType: 'shipment', shipmentNumber: 'SH-1', sourceType, legType,
      orderId: isSale ? 'tx' : null, rentalId: isSale ? null : 'tx',
      supplierCompanyId: 'supplier', deliveryProviderCompanyId: 'carrier', customerId: 'buyer',
      status: 'assigned', pickup: point, dropoff: point, trackingHistory: [],
    };
    let transaction = {
      id: 'tx', companyId: 'supplier', customerId: 'buyer',
      status: isSale ? 'confirmed' : legType === 'delivery' ? 'approved' : 'delivered',
      payment: { status: 'paid' }, delivery: { method: 'delivery' }, statusHistory: [],
    };
    let account = carrier;
    let shipmentWrites = 0;
    let transactionWrites = 0;
    const api = Object.create(DeliveryApiService.prototype);
    api.auth = { user: () => account };
    api.http = {
      get: async () => shipment,
      put: async (_url, patch) => { shipmentWrites++; return shipment = { ...shipment, ...patch }; },
    };
    const service = Object.create(isSale ? OrderService.prototype : RentalService.prototype);
    service.url = 'test-transactions';
    service.auth = api.auth;
    service.alerts = { orderChanged: () => {}, rentalChanged: () => {} };
    service.http = {
      get: async () => transaction,
      put: async (_url, patch) => { transactionWrites++; return transaction = { ...transaction, ...patch }; },
    };
    const sync = value => isSale ? service.syncCarrierProgress(value) : service.syncCarrierDelivery(value);

    const report = status => api.updateProgress(shipment, 'carrier', { status, note: 'Handed over in person' }, physicalTime);
    const pickup = await report('picked_up');
    assert.equal(pickup.status, 'assigned');
    assert.equal(pickup.pickedUpAt, null);
    assert.equal(await report('picked_up'), null, 'the carrier cannot report the same handoff twice');
    assert.equal(await report('in_transit'), null, 'the carrier cannot move on before confirmation');
    await sync(pickup);
    assert.equal(transactionWrites, 0);

    account = receiptActor;
    assert.equal(await api.confirmHandoff(pickup, 'picked_up'), null, 'the opposite role cannot confirm this handoff');
    account = { ...pickupActor, id: 'someone-else', companyId: 'another-company' };
    assert.equal(await api.confirmHandoff(pickup, 'picked_up'), null, 'an unrelated account cannot confirm');
    account = pickupActor;
    const collected = await api.confirmHandoff(pickup, 'picked_up');
    assert.equal(collected.status, 'picked_up');
    assert.equal(collected.pickedUpAt, physicalTime);
    assert.equal(collected.pickupProof.handoff.confirmedByUserId, pickupActor.id);
    await sync(collected);
    await sync(await api.confirmHandoff(collected, 'picked_up'));
    assert.equal(shipmentWrites, 2);
    assert.equal(transactionWrites, isSale ? 1 : 0);
    if (isSale) assert.equal(transaction.status, 'shipped');

    account = carrier;
    assert.equal((await report('in_transit')).status, 'in_transit');
    const arrival = await report('delivered');
    assert.equal(arrival.status, 'in_transit');
    assert.equal(arrival.deliveredAt, null);
    await sync(arrival);
    assert.equal(transactionWrites, isSale ? 1 : 0);
    account = pickupActor;
    assert.equal(await api.confirmHandoff(arrival, 'delivered'), null);
    account = receiptActor;
    const delivered = await api.confirmHandoff(arrival, 'delivered');
    assert.equal(delivered.status, 'delivered');
    assert.equal(delivered.deliveredAt, physicalTime);
    assert.equal(delivered.deliveryProof.handoff.confirmedByUserId, receiptActor.id);
    assert.ok(delivered.deliveryProof.handoff.confirmedAt);
    await sync(delivered);
    await sync(await api.confirmHandoff(delivered, 'delivered'));
    assert.equal(shipmentWrites, 5);
    assert.equal(transaction.status, 'delivered');
    assert.equal(transactionWrites, isSale ? 2 : legType === 'delivery' ? 1 : 0);
  }
});

test('service bookings keep their carrier-confirmed delivery steps', () => {
  const { prepareCarrierProgressUpdate } = load(new URL('../../members/dana/delivery/delivery-rules.ts', customer));
  const current = { sourceType: 'booking', bookingId: 'booking-1', legType: 'delivery', status: 'in_transit', trackingHistory: [] };
  const changes = prepareCarrierProgressUpdate(current, { status: 'delivered', note: 'Reached the venue' }, '2026-12-03T09:00:00Z');
  assert.equal(changes.status, 'delivered');
  assert.equal(changes.deliveryProof.handoff, undefined);
});

test('expires approved unpaid rentals and keeps paid rentals', async () => {
  const service = Object.create(RentalService.prototype);
  service.auth = { user: () => ({ id: 'customer-1', role: 'customer' }) };
  service.url = 'test-rentals';
  let record = { id: 'r1', customerId: 'customer-1', companyId: 'c1', productId: 'p1',
    status: 'approved', statusHistory: [{ status: 'approved', at: '2020-01-01T00:00:00Z' }] };
  let writes = 0;
  service.http = {
    get: async (url, options) => options ? [record] : record,
    put: async (_url, patch) => { writes++; return record = { ...record, ...patch }; },
  };
  assert.deepEqual(await service.getByProduct('p1'), []);
  assert.equal((await service.getById('r1', 'customer-1')).status, 'cancelled');
  assert.equal((await service.getById('r1', 'customer-1')).status, 'cancelled');
  assert.equal(writes, 1);
  record = { ...record, status: 'approved', payment: { status: 'paid' } };
  assert.equal((await service.getById('r1', 'customer-1')).status, 'approved');
  assert.equal(writes, 1);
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

test('records damage as unpaid on a rental without a deposit', async () => {
  const service = Object.create(RentalService.prototype);
  const template = rentalRecord();
  const rental = {
    ...template,
    id: 'rental-without-deposit',
    status: 'delivered',
    statusHistory: [],
    delivery: { ...template.delivery, method: 'pickup' },
    pricing: { ...template.pricing, deposit: 0, depositStatus: null },
    returnCheck: { conditionBefore: 'Good' },
  };
  service.url = 'test-rentals';
  service.alerts = { rentalChanged: () => {} };
  const patches = [];
  service.http = {
    get: async () => rental,
    put: async (_url, patch) => {
      patches.push(patch);
      return { ...rental, ...patch };
    },
  };
  const recordReturn = (condition, amount) => service.updateCompanyStatus(
    rental.id, rental.companyId, 'supplier-user', 'returned', false, condition, 'Cracked leg', amount,
  );

  await assert.rejects(recordReturn('Good', 10), /valid damage charge/);
  assert.equal(patches.length, 0);

  const saved = await recordReturn('Damaged', 10);
  assert.equal(patches.length, 1);
  assert.equal(saved.status, 'returned');
  assert.equal(saved.returnCheck.damageCharge, 10);
  assert.equal(saved.returnCheck.settlement.depositDeducted, 0);
  assert.equal(saved.returnCheck.settlement.depositRefund, 0);
  assert.equal(saved.returnCheck.settlement.balanceDue, 10);
  assert.equal(saved.payment, rental.payment);

  rental.pricing = template.pricing;
  await assert.rejects(recordReturn('Damaged', 31), /remaining held deposit/);
  assert.equal(patches.length, 1);
});

test('charges the agreed daily price for each late day and rented unit', () => {
  const template = rentalRecord();
  for (const unitPricePerDay of [30, 70]) {
    const rental = { ...template, quantity: 1, agreement: { version: 'rental-agreement-v3' },
      pricing: { ...template.pricing, unitPricePerDay } };
    assert.equal(calculateReturnSettlement(rental, '2099-01-05', 0).lateFee, unitPricePerDay);
    assert.equal(calculateReturnSettlement(rental, '2099-01-06', 0).lateFee, unitPricePerDay * 2);
    assert.equal(calculateReturnSettlement({ ...rental, quantity: 2 }, '2099-01-06', 0).lateFee, unitPricePerDay * 4);
  }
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

test('accepted quote checkout preserves purchase and rental prices and retries without duplicates', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const storage = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
  } });
  try {
    for (const kind of ['purchase', 'rental']) {
      const customerId = 'quote-customer';
      const eventId = 'event-1';
      const rfqId = 'rfq-' + kind;
      const acceptedQuoteId = 'quote-' + kind;
      const ref = { eventId, rfqId, acceptedQuoteId };
      const orderRows = [], rentalRows = [];
      const address = { id: 'address-1' };
      const isRental = kind === 'rental';
      const dates = { startDate: '2099-03-01', endDate: '2099-03-03' };
      const line = { kind, itemId: 'line-1', productId: 'product-1', offeredQuantity: 2,
        offerMode: isRental ? 'rent' : 'sale', unitPrice: 34, subtotal: 68,
        ...(isRental ? { rentalPeriod: dates } : {}) };
      const offer = { id: acceptedQuoteId, rfqId, companyId: 'supplier-1', version: 2, currency: 'JOD',
        items: [line], deliveryFee: 5, deposit: isRental ? 20 : 0, createdAt: '2026-12-01T00:00:00Z' };
      const request = { id: rfqId, customerId, eventId, status: 'awarded', acceptedQuoteId,
        supplierIds: ['supplier-1'], quotes: [offer] };
      let loseResponse = true;
      const failAfterWrite = saved => {
        if (loseResponse) { loseResponse = false; throw new Error('Lost response'); }
        return saved;
      };
      const checkout = new CartCheckoutService({
        open: () => assert.fail('Quote checkout must not open the cart'),
        get: () => assert.fail('Quote checkout must not clear the cart'),
      }, {
        getById: async () => ({ id: 'product-1', name: 'Chair', companyId: 'supplier-1',
          isActive: true, status: 'published', offerType: isRental ? 'rent' : 'sale', images: [],
          sale: { price: 100 }, rental: { dailyPrice: 99, minDays: 1, maxDays: 10 },
          stock: { forSale: 3, forRent: 3 } }),
      }, { getById: async () => ({ addresses: [address] }) }, {
        getByCustomer: async () => orderRows,
        create: async data => { const saved = { ...data, id: 'order-1' }; orderRows.push(saved); return failAfterWrite(saved); },
        confirmPaidPurchase: async order => { order.status = 'confirmed'; },
      }, {
        getByProduct: async () => rentalRows, getByCustomer: async () => rentalRows,
        create: async data => { const saved = { ...data, id: 'rental-1' }; rentalRows.push(saved); return failAfterWrite(saved); },
      }, { getAccessibleEvents: async () => [{ id: eventId }] },
      { saveConfirmed: async () => {} }, {},
      { user: () => ({ id: customerId, role: 'customer' }) },
      { listPublic: async () => [{ id: 'supplier-1' }] }, { list: async () => [request] });
      await assert.rejects(checkout.quote(customerId, undefined, { ...ref, acceptedQuoteId: 'wrong' }), /could not be verified/);
      const quote = await checkout.quote(customerId, undefined, ref);
      assert.equal(quote.total, isRental ? 93 : 73);
      const id = checkout.start(customerId, address, quote);
      await assert.rejects(checkout.pay(checkout.get(id, customerId), 'wallet'), /Lost response/);
      assert.equal(checkout.start(customerId, address, quote), id);
      await Promise.all([checkout.pay(checkout.get(id, customerId), 'wallet'), checkout.pay(checkout.get(id, customerId), 'wallet')]);
      const rows = isRental ? rentalRows : orderRows;
      assert.equal(rows.length, 1);
      const [record] = rows;
      assert.equal(record.eventId, eventId);
      assert.equal(record.rfqId, rfqId);
      assert.equal(record.acceptedQuoteId, acceptedQuoteId);
      assert.equal(record.pricing.deliveryFee, 5);
      assert.equal(record.pricing.subtotal, 68);
      if (isRental) {
        assert.equal(record.status, 'pending');
        assert.equal(record.pricing.deposit, 20);
        assert.equal(record.pricing.unitPricePerDay, 17);
        assert.equal(record.payment, undefined);
      } else {
        assert.equal(record.payment.amount, 73);
        assert.equal(record.items[0].unitPrice, 34);
      }
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  }
});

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
