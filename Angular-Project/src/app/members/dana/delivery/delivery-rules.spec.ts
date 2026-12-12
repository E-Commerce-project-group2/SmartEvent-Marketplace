import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listProviderDeliveries, normalizeDeliveryShipment, listShipmentsForOrder, listShipmentsForRental, prepareDeliveryProgressUpdate, productPickupProblem, serviceBookingPickupProblem } from './delivery-rules';

const shipment = (overrides: Record<string, unknown> = {}) => ({
  recordType: 'shipment', id: '1', shipmentNumber: 'SHP-1', orderId: 100, rentalId: null, legType: 'delivery',
  supplierCompanyId: 10, deliveryProviderCompanyId: 20, deliveryServiceId: 30, contractId: 900,
  customerId: 300, status: 'pending', pickup: { name: 'Supplier', phone: '0790', address: 'A', city: 'Amman' },
  dropoff: { name: 'Customer', phone: '0791', address: 'B', city: 'Zarqa' }, vehicle: null, driver: null,
  scheduledPickupAt: '2026-12-10T10:00:00Z', pickedUpAt: null, estimatedDeliveryAt: '2026-12-10T12:00:00Z', deliveredAt: null,
  deliveryFee: 5, feePayer: 'customer', currency: 'JOD', trackingHistory: [{ status: 'pending', at: '2026-12-09T10:00:00Z', note: 'Shipment created', location: null }],
  pickupProof: null, deliveryProof: null, exception: null, createdAt: '2026-12-09T10:00:00Z', updatedAt: '2026-12-09T10:00:00Z',
  ...overrides,
});

test('lists only complete shipments assigned to this delivery provider', () => {
  const result = listProviderDeliveries([
    shipment(), shipment({ id: '2', deliveryProviderCompanyId: 21 }),
    { id: '15', name: 'Unrelated MockAPI placeholder', avatar: 'https://example.test/avatar.jpg' },
  ], '20');
  assert.deepEqual(result.map((item) => item.id), ['1']);
});

test('links sale shipments only to the matching order and never duplicates rental shipments', () => {
  const rows = [
    shipment({ id: 'order', orderId: 500, rentalId: null }),
    shipment({ id: 'rental', orderId: null, rentalId: 700, legType: 'return' }),
    shipment({ id: 'ambiguous', orderId: 500, rentalId: 700 }),
    shipment({ id: 'other-order', orderId: 501, rentalId: null }),
  ];
  assert.deepEqual(listShipmentsForOrder(rows, '500').map((item) => item.id), ['order']);
  assert.deepEqual(listShipmentsForRental(rows, '700').map((item) => item.id), ['rental']);
});

test('uses sourceType to disambiguate a legacy record containing both source IDs', () => {
  const row = shipment({ id: 'legacy', sourceType: 'rental', orderId: 500, rentalId: 700 });
  assert.deepEqual(listShipmentsForOrder([row], '500'), []);
  assert.deepEqual(listShipmentsForRental([row], '700').map((item) => item.id), ['legacy']);
});

test('provider assignment requires vehicle and driver details and records assigned status', () => {
  const current = shipment();
  assert.equal(prepareDeliveryProgressUpdate(current, { status: 'assigned' }, '2026-12-09T11:00:00Z'), null);
  const changes = prepareDeliveryProgressUpdate(current, {
    status: 'assigned', note: 'Driver assigned',
    vehicle: { type: 'van', plateNumber: '12-34567', model: 'Hyundai H1', color: 'white' },
    driver: { name: 'Omar Saleh', phone: '0791234567' },
  }, '2026-12-09T11:00:00Z');
  assert.equal(changes?.status, 'assigned');
  assert.equal(changes?.vehicle?.plateNumber, '12-34567');
  assert.equal(changes?.driver?.name, 'Omar Saleh');
  assert.equal(changes?.trackingHistory?.length, 2);
});

test('pickup and delivery transitions require proof notes and set their timestamps', () => {
  const assigned = shipment({ status: 'assigned', vehicle: { type: 'van', plateNumber: '12-34567', model: 'H1', color: 'white' }, driver: { name: 'Omar', phone: '079' } });
  assert.equal(prepareDeliveryProgressUpdate(assigned, { status: 'picked_up' }, '2026-12-09T11:00:00Z'), null);
  const pickup = prepareDeliveryProgressUpdate(assigned, { status: 'picked_up', note: 'Items checked', location: 'Amman' }, '2026-12-09T11:00:00Z');
  assert.equal(pickup?.pickedUpAt, '2026-12-09T11:00:00Z');
  assert.equal(pickup?.pickupProof?.notes, 'Items checked');
  const inTransit = { ...assigned, status: 'in_transit', trackingHistory: pickup!.trackingHistory };
  const delivered = prepareDeliveryProgressUpdate(inTransit, { status: 'delivered', note: 'Received by customer', location: 'Zarqa' }, '2026-12-09T12:00:00Z');
  assert.equal(delivered?.deliveredAt, '2026-12-09T12:00:00Z');
  assert.equal(delivered?.deliveryProof?.notes, 'Received by customer');
});

test('service delivery pickup must be future and before event start; return pickup waits until after event end', () => {
  const event = { date: '2026-12-20', startTime: '18:00', endTime: '23:00' };
  const outbound = shipment({ sourceType: 'booking', orderId: null, bookingId: 'B7', legType: 'delivery', scheduledPickupAt: null });
  assert.equal(serviceBookingPickupProblem(outbound as never, event, '2026-12-20T17:00', 'assigned', Date.parse('2026-12-19T10:00:00Z')), '');
  assert.match(serviceBookingPickupProblem(outbound as never, event, '2026-12-20T18:00', 'assigned', Date.parse('2026-12-19T10:00:00Z')), /before the event starts/);
  assert.match(serviceBookingPickupProblem(outbound as never, event, '2026-12-19T09:00', 'assigned', Date.parse('2026-12-19T10:00:00Z')), /future/);
  assert.match(serviceBookingPickupProblem(outbound as never, event, '2026-02-30T12:00', 'assigned', Date.parse('2026-01-01T10:00:00Z')), /valid Jordan date and time/);

  const back = shipment({ sourceType: 'booking', orderId: null, bookingId: 'B7', legType: 'return', scheduledPickupAt: '2026-12-20T19:30:00.000Z' });
  assert.match(serviceBookingPickupProblem(back as never, event, '', 'assigned'), /after the event ends/);
  const afterEvent = { ...back, scheduledPickupAt: '2026-12-21T00:30:00.000Z' };
  assert.equal(serviceBookingPickupProblem(afterEvent as never, event, '', 'assigned', Date.parse('2026-12-20T18:00:00Z')), '');
  assert.match(serviceBookingPickupProblem(afterEvent as never, event, '', 'picked_up', Date.parse('2026-12-20T18:00:00Z')), /too early/);
  assert.equal(serviceBookingPickupProblem(afterEvent as never, event, '', 'picked_up', Date.parse('2026-12-21T00:30:00Z')), '');
});

test('product pickup waits for the planned time on both legs; an early return may start sooner; services are not affected', () => {
  // shipment() is planned for pickup at 2026-12-10T10:00:00Z
  const before = Date.parse('2026-12-10T09:59:00Z');
  const atTime = Date.parse('2026-12-10T10:00:00Z');

  const sale = shipment({ sourceType: 'order', status: 'assigned' });
  assert.match(productPickupProblem(sale as never, 'picked_up', before), /too early to confirm pickup/);
  assert.equal(productPickupProblem(sale as never, 'picked_up', atTime), '');
  assert.equal(productPickupProblem(sale as never, 'failed', before), '', 'an exception can still be reported');

  const rentalOut = shipment({ sourceType: 'rental', orderId: null, rentalId: 700, status: 'assigned' });
  assert.match(productPickupProblem(rentalOut as never, 'picked_up', before), /too early to confirm pickup/);

  const rentalBack = shipment({ sourceType: 'rental', orderId: null, rentalId: 700, legType: 'return', status: 'assigned' });
  assert.match(productPickupProblem(rentalBack as never, 'picked_up', before), /too early to collect the rental/);
  assert.equal(productPickupProblem(rentalBack as never, 'picked_up', atTime), '');
  // early return at 11:30 Jordan time = 08:30Z, before the planned 10:00Z
  assert.equal(productPickupProblem(rentalBack as never, 'picked_up', Date.parse('2026-12-10T08:30:00Z'), '2026-12-10T11:30'), '');
  assert.match(productPickupProblem(rentalBack as never, 'picked_up', Date.parse('2026-12-10T08:29:00Z'), '2026-12-10T11:30'), /too early/);
  // an early return time later than the plan does not delay the plan
  assert.equal(productPickupProblem(rentalBack as never, 'picked_up', atTime, '2026-12-10T15:00'), '');

  assert.equal(productPickupProblem(shipment({ scheduledPickupAt: null }) as never, 'picked_up', before), '', 'no planned time saved');
  const service = shipment({ sourceType: 'booking', orderId: null, bookingId: 'B7', legType: 'return', status: 'assigned' });
  assert.equal(productPickupProblem(service as never, 'picked_up', before), '', 'service bookings keep their own rule');
});

test('rejects skipped and repeated transitions and records failed trips as exceptions', () => {
  assert.equal(prepareDeliveryProgressUpdate(shipment(), { status: 'delivered', note: 'Done' }, '2026-12-09T11:00:00Z'), null);
  assert.equal(prepareDeliveryProgressUpdate(shipment({ status: 'delivered' }), { status: 'delivered', note: 'Done' }, '2026-12-09T11:00:00Z'), null);
  const failed = prepareDeliveryProgressUpdate(shipment({ status: 'assigned' }), { status: 'failed', note: 'Customer unavailable' }, '2026-12-09T11:00:00Z');
  assert.equal(failed?.exception?.reason, 'Customer unavailable');
  assert.equal(failed?.exception?.resolved, false);
});

test('legacy rows without recordType, contracts, and rows with both ids but no sourceType are not shipments', () => {
  assert.equal(normalizeDeliveryShipment(shipment({ recordType: undefined })), null, 'legacy row');
  assert.equal(normalizeDeliveryShipment(shipment({ recordType: 'contract' })), null, 'contract');
  assert.equal(normalizeDeliveryShipment(shipment({ orderId: 8, rentalId: 11 })), null, 'both ids, no sourceType');
  assert.equal(normalizeDeliveryShipment(shipment({ orderId: null, rentalId: null })), null, 'no transaction');
  assert.ok(normalizeDeliveryShipment(shipment({ orderId: 8, rentalId: 11, sourceType: 'order' })), 'explicit sourceType is accepted');
});
