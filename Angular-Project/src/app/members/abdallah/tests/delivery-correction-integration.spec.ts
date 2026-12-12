// Permanent isolated integration tests for the Delivery integration correction phase (simplified scope): purchase
// delivery, rental delivery and return, booking delivery, contract acceptance, fleet assignment, status
// synchronization, cross-company isolation, and the booking-execution delivery gate. Isolated fixtures: the first
// block is pure logic, no Angular DI; the last block (booking execution gate) mocks BookingService's dependencies
// via Injector.create, the same pattern core/auth/tests/flow.spec.ts uses. No live MockAPI writes anywhere.
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cityGovernorateIndex, contractFor, contractTransition, governorateOfCity, isEligibleDeliveryProvider, resolveGovernorate,
  SHIPPABLE, shipmentProblem,
} from '../../../core/integration/delivery-cycle';
import type { DeliveryContract } from '../../../core/integration/delivery-cycle';
import { deliveryReport } from '../../../core/integration/delivery-report';
import { prepareDeliveryProgressUpdate } from '../../dana/delivery/delivery-rules';
import type { DeliveryShipment, DeliveryStatus } from '../../dana/delivery/delivery-rules';
import { busyVehicleIds, matchVehicles } from '../../../core/integration/delivery-trips';
import type { FleetVehicle } from '../../../core/integration/delivery-trips';
import { BookingService } from '../../../core/services/booking.service';
import { AuthService } from '../../../core/auth/auth.service';
import { DANA_MOCK_API } from '../../dana/dana-mock-api';
import { OrderShipmentService } from '../../../features/customer/cart/order-shipment.service';
import { MasterOrderService } from '../../../features/customer/cart/master-order.service';
import type { BookingRecord } from '../../../core/models/booking.model';

const dropoff = { name: 'Dana', phone: '0790000000', address: 'Street 1', city: 'Amman' };

function contract(overrides: Partial<DeliveryContract> = {}): DeliveryContract {
  return {
    id: 'c1', recordType: 'contract', supplierCompanyId: '14', deliveryProviderCompanyId: '11',
    status: 'proposed', serviceAreas: ['Amman'], feePerLeg: null, feePayer: null, createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

// ---- 1. Purchase delivery: orders require one-way delivery only, never a return leg ----

test('purchase delivery: SHIPPABLE has order:delivery but no order:return - one-way only', () => {
  assert.ok('order:delivery' in SHIPPABLE);
  assert.ok(!('order:return' in SHIPPABLE));
});

test('purchase delivery: a confirmed/shipped order is shippable, an active contract is required, duplicate legs are blocked', () => {
  const active = contract({ status: 'active' });
  for (const status of SHIPPABLE['order:delivery']) {
    const source = { type: 'order' as const, id: '1', supplierCompanyId: '14', customerId: 'u1', status, dropoff };
    assert.equal(shipmentProblem(source, 'delivery', active, []), '');
  }
  const source = { type: 'order' as const, id: '1', supplierCompanyId: '14', customerId: 'u1', status: 'placed', dropoff };
  assert.match(shipmentProblem(source, 'delivery', active, []), /cannot be requested/, 'not yet confirmed');
  assert.match(shipmentProblem({ ...source, status: 'confirmed' }, 'delivery', null, []), /No active delivery contract/);
});

test('purchase delivery: an order can never request a return leg', () => {
  const source = { type: 'order' as const, id: '1', supplierCompanyId: '14', customerId: 'u1', status: 'confirmed', dropoff };
  assert.equal(shipmentProblem(source, 'return', contract({ status: 'active' }), []), 'This transaction does not support a return leg.');
});

// ---- 2. Rental delivery and return ----

test('rental delivery and return: SHIPPABLE requires both legs, each gated on its own rental status', () => {
  assert.deepEqual(SHIPPABLE['rental:delivery'], ['approved']);
  assert.deepEqual(SHIPPABLE['rental:return'], ['delivered', 'overdue']);
});

test('rental delivery and return: the delivery leg and the return leg do not block each other (distinct legType)', () => {
  const active = contract({ status: 'active' });
  const source = { type: 'rental' as const, id: '77', supplierCompanyId: '14', customerId: 'u1', status: 'approved', dropoff };
  const openDeliveryLeg = [{ recordType: 'shipment', rentalId: '77', legType: 'delivery', status: 'in_transit' }];
  // the delivery leg already open never blocks requesting the (later) return leg
  assert.equal(shipmentProblem({ ...source, status: 'delivered' }, 'return', active, openDeliveryLeg), '');
  // but a second delivery leg while one is already open is blocked
  assert.match(shipmentProblem(source, 'delivery', active, openDeliveryLeg), /already exists/);
});

// ---- 3. Booking delivery, including the governorate resolution fix ----

test('booking delivery: SHIPPABLE only allows the delivery leg, from a confirmed booking', () => {
  assert.deepEqual(SHIPPABLE['booking:delivery'], ['confirmed']);
  assert.ok(!('booking:return' in SHIPPABLE));
});

test('booking delivery: governorate resolves from an exact governorate name, or from existing location data, never guessed', () => {
  const governorates = ['Amman', 'Zarqa', 'Irbid'];
  assert.equal(resolveGovernorate('Amman', governorates, new Map()), 'Amman');
  const known = cityGovernorateIndex([{ city: 'Sahab', governorate: 'Amman' }]);
  assert.equal(resolveGovernorate('Sahab', governorates, known), 'Amman', 'resolved from an existing company address city/governorate pair');
  assert.equal(resolveGovernorate('  sahab ', governorates, known), 'Amman', 'normalized match');
  assert.equal(resolveGovernorate('Nowhere In Particular', governorates, known), '', 'unresolved stays empty, never guessed');
});

test('booking delivery: a confirmed booking is shippable once its governorate resolves and an active contract covers it', () => {
  const active = contract({ status: 'active', serviceAreas: ['Amman'] });
  const source = { type: 'booking' as const, id: '5', supplierCompanyId: '14', customerId: 'u1', status: 'confirmed', dropoff };
  assert.equal(shipmentProblem(source, 'delivery', active, []), '');
  assert.match(shipmentProblem({ ...source, status: 'pending' }, 'delivery', active, []), /cannot be requested/, 'not yet confirmed');
});

// ---- 4. Contract acceptance ----

test('contract acceptance: only the provider can accept/decline, only from proposed; eligibility requires approved + service_provider + matching category', () => {
  assert.equal(contractTransition(contract(), 'provider', 'accept').status, 'active');
  assert.throws(() => contractTransition(contract(), 'supplier', 'accept'), /Only the delivery provider/);
  assert.throws(() => contractTransition(contract({ status: 'active' }), 'provider', 'accept'), /no longer waiting/);

  const deliveryCatId = '15';
  assert.equal(isEligibleDeliveryProvider({ id: '11', status: 'approved', companyType: 'service_provider', serviceCategoryId: '15' }, deliveryCatId), true);
  assert.equal(isEligibleDeliveryProvider({ id: '14', status: 'approved', companyType: 'service_provider', serviceCategoryId: '2' }, deliveryCatId), false, 'wrong category');
  assert.equal(isEligibleDeliveryProvider({ id: '11', status: 'pending', companyType: 'service_provider', serviceCategoryId: '15' }, deliveryCatId), false, 'not approved');
  assert.equal(isEligibleDeliveryProvider({ id: '11', status: 'approved', companyType: 'service_provider', serviceCategoryId: '15' }, null), false, 'category never resolved: fail closed');
});

test('contract acceptance: an active contract can only be ended by either party, with a reason', () => {
  const active = contract({ status: 'active' });
  assert.throws(() => contractTransition(active, 'supplier', 'end', ''), /Give a reason/);
  const ended = contractTransition(active, 'provider', 'end', 'no longer needed');
  assert.equal(ended.status, 'ended');
});

// ---- 5. Fleet assignment (existing behavior preserved, not expanded) ----

const fleet: FleetVehicle[] = [{ id: 'v1', deliveryProviderCompanyId: '11', type: 'Van', plateNumber: 'P1', model: 'M', color: 'White', payloadKg: 500, volumeM3: 3, active: true }];

test('fleet assignment: a vehicle already on a same-day trip is excluded, preventing double-booking', () => {
  const otherShipment = { id: 's2', recordType: 'shipment', status: 'assigned', trip: { vehicleId: 'v1', plateNumber: 'P1', scheduledPickupAt: '2026-12-15T09:00:00.000Z', acceptedAt: 'now' } };
  const newShipment = { id: 's3', recordType: 'shipment', status: 'pending' };
  assert.ok(busyVehicleIds([otherShipment, newShipment], '2026-12-15', 's3').has('v1'));
  const match = matchVehicles(newShipment, fleet, [otherShipment, newShipment], '2026-12-15T14:00:00.000Z');
  assert.deepEqual(match.candidates, []);
});

// ---- 6. Status synchronization ----

function shipment(status: DeliveryStatus): DeliveryShipment {
  return {
    id: 's1', shipmentNumber: 'SH-1', legType: 'delivery', supplierCompanyId: '14', deliveryProviderCompanyId: '11',
    status, pickup: { name: 'A', phone: '1', address: 'x', city: 'Amman' }, dropoff: { name: 'B', phone: '2', address: 'y', city: 'Amman' },
    vehicle: null, driver: null, trackingHistory: [], pickupProof: null, deliveryProof: null, exception: null,
  };
}
// Well-formed values (approved 2026-12-11): deliveryAssignmentProblem() now checks plate/phone format for every
// non-booking assignment, so a placeholder like 'P1'/'07900' is correctly rejected - these satisfy that format.
const vehicle = { type: 'Van', plateNumber: '12-34567', model: 'M', color: 'White' };
const driver = { name: 'D', phone: '0791234567' };

test('status synchronization: the full happy path, one step at a time', () => {
  let s = shipment('pending');
  for (const next of ['assigned', 'picked_up', 'in_transit', 'delivered'] as DeliveryStatus[]) {
    const patch = prepareDeliveryProgressUpdate(s, { status: next, note: 'ok', vehicle, driver }, '2026-12-10T00:00:00.000Z');
    assert.ok(patch, `pending->...->${next} should be a valid step`);
    s = { ...s, ...patch } as DeliveryShipment;
  }
  assert.equal(s.status, 'delivered');
});

test('status synchronization: a skipped or self transition is rejected, and cancelled is unreachable', () => {
  assert.equal(prepareDeliveryProgressUpdate(shipment('pending'), { status: 'delivered', note: 'ok' }, 'now'), null);
  assert.equal(prepareDeliveryProgressUpdate(shipment('assigned'), { status: 'assigned', note: 'ok' }, 'now'), null);
  for (const from of ['pending', 'assigned', 'picked_up', 'in_transit'] as DeliveryStatus[]) {
    assert.equal(prepareDeliveryProgressUpdate(shipment(from), { status: 'cancelled', note: 'x' }, 'now'), null);
  }
});

test('status synchronization: a failed shipment patch never carries any order/rental/booking id - failure does not reach into the source transaction', () => {
  const patch = prepareDeliveryProgressUpdate(shipment('in_transit'), { status: 'failed', note: 'blocked road' }, '2026-12-10T00:00:00.000Z');
  assert.ok(patch);
  const keys = Object.keys(patch);
  for (const forbidden of ['orderId', 'rentalId', 'bookingId']) assert.ok(!keys.includes(forbidden), `${forbidden} must not appear in a shipment progress patch`);
  assert.equal(patch!.status, 'failed');
  assert.ok(patch!.exception);
});

test('status synchronization: deliveryReport aggregates real shipments only, excluding the 14 legacy rows with no recordType', () => {
  const legacyRow = { orderId: '5000', rentalId: '7000', deliveryProviderCompanyId: '20', status: 'pending' };
  const realShipment = { recordType: 'shipment', status: 'delivered', legType: 'delivery', quoteStatus: 'quoted', deliveryFee: 2.5 };
  const report = deliveryReport([legacyRow, legacyRow, realShipment]);
  assert.equal(report.shipments, 1);
  assert.equal(report.delivered, 1);
  assert.equal(report.quotedFees, 2.5);
});

// ---- 7. Cross-company isolation ----

test('cross-company isolation: another company\'s active contract never covers this supplier\'s shipment request', () => {
  const source = { type: 'order' as const, id: '1', supplierCompanyId: '14', customerId: 'u1', status: 'confirmed', dropoff };
  const othersContract = contract({ status: 'active', supplierCompanyId: '999' });
  assert.match(shipmentProblem(source, 'delivery', othersContract, []), /No active delivery contract/);
});

test('cross-company isolation: contractFor only returns a contract belonging to the requesting supplier, never another company\'s', () => {
  const contracts = [
    contract({ id: 'c1', supplierCompanyId: '14', status: 'active', serviceAreas: ['Amman'] }),
    contract({ id: 'c2', supplierCompanyId: '999', status: 'active', serviceAreas: ['Amman'] }),
  ];
  assert.equal(contractFor(contracts, '14', 'Amman')?.id, 'c1');
  assert.equal(contractFor(contracts, '555', 'Amman'), null, 'a company with no contract of its own gets none, never another company\'s');
});

test('governorateOfCity unchanged: still exact-match only on its own (the index wrapper is additive, not a replacement)', () => {
  assert.equal(governorateOfCity('Sahab', ['Amman']), '');
  assert.equal(governorateOfCity('Amman', ['Amman']), 'Amman');
});

// ---- 8. Booking execution respects the delivery completion gate (final testing pass) ----

function bookingFixture(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'b1', bookingNumber: 'BK-1', customerId: 'u1', companyId: 'c1', serviceId: 's1', serviceType: 'service',
    serviceSnapshot: { name: 'Catering' }, eventType: 'wedding', schedule: { date: '2026-12-20', startTime: '10:00', endTime: '14:00' },
    guests: 50, package: { id: 'p1', name: 'Basic' }, menuSelection: [], location: { address: 'x', city: 'Amman' },
    notes: '', pricing: { base: 100, extras: [], total: 100, currency: 'JOD' }, status: 'confirmed', statusHistory: [], paymentId: null,
    ...overrides,
  } as BookingRecord;
}

function bookingServiceWith(getById: () => Promise<BookingRecord>, linkedShipments: unknown[]): BookingService {
  const injector = Injector.create({
    providers: [
      { provide: DANA_MOCK_API, useValue: { get: getById, update: async (_r: string, _id: string, data: unknown) => data } },
      { provide: AuthService, useValue: { user: () => null } },
      { provide: OrderShipmentService, useValue: { getLinked: async () => linkedShipments } },
      { provide: MasterOrderService, useValue: { addAllocation: async () => undefined } },
    ],
  });
  return runInInjectionContext(injector, () => new BookingService());
}

test('booking execution gate: no delivery was ever requested for this booking - execution may begin', async () => {
  const svc = bookingServiceWith(async () => bookingFixture(), []);
  const result = await svc.updateExecutionByProvider('b1', 'c1', 'u2', 'setup', 'starting', []);
  assert.ok(result);
});

test('booking execution gate: a requested delivery that is NOT yet delivered blocks execution', async () => {
  const svc = bookingServiceWith(async () => bookingFixture(),
    [{ id: 'sh1', recordType: 'shipment', legType: 'delivery', status: 'in_transit', supplierCompanyId: 'c1' }]);
  await assert.rejects(
    () => svc.updateExecutionByProvider('b1', 'c1', 'u2', 'setup', 'starting', []),
    /Wait for the delivery provider to confirm this shipment/,
  );
});

test('booking execution gate: a delivered shipment lets execution begin', async () => {
  const svc = bookingServiceWith(async () => bookingFixture(),
    [{ id: 'sh1', recordType: 'shipment', legType: 'delivery', status: 'delivered', supplierCompanyId: 'c1' }]);
  const result = await svc.updateExecutionByProvider('b1', 'c1', 'u2', 'setup', 'starting', []);
  assert.ok(result);
});

test('booking execution gate: only re-checked on the first execution step, not later ones', async () => {
  const svc = bookingServiceWith(async () => bookingFixture({ execution: { status: 'setup', updatedAt: 'now', history: [] } }),
    [{ id: 'sh1', recordType: 'shipment', legType: 'delivery', status: 'in_transit', supplierCompanyId: 'c1' }]);
  const result = await svc.updateExecutionByProvider('b1', 'c1', 'u2', 'in_progress', 'continuing', []);
  assert.ok(result, 'already past the gate (setup -> in_progress): a still-undelivered shipment does not re-block it');
});
