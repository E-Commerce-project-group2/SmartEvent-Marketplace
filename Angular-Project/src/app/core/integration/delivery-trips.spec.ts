import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptProblem, applyReplan, buildReplan, buildSettlement, buildTrip, buildVehicle, cargoProblem, declineProblem, matchVehicles,
  normalizeVehicle, predefinedVehicle, replanProblem, replanResponseProblem, settlementStatement, vehicleProblems,
} from './delivery-trips';
import type { FleetVehicle } from './delivery-trips';

const now = new Date('2026-12-09T10:00:00Z');
const van: FleetVehicle = {
  id: 'v1', deliveryProviderCompanyId: 'P', type: 'Van', plateNumber: '12-3456', model: 'Hiace', color: 'White', payloadKg: 1000, volumeM3: 8,
  active: true, driverName: 'Omar Saleh', driverPhone: '+962790000101', createdAt: '2026-12-01T00:00:00.000Z',
};
const truck: FleetVehicle = { ...van, id: 'v2', plateNumber: '22-1111', type: 'Truck', payloadKg: 5000, volumeM3: 30, createdAt: '2026-12-02T00:00:00.000Z' };
const shipment = { recordType: 'shipment', id: 's1', status: 'pending', deliveryProviderCompanyId: 'P', customerId: 'C', cargo: { weightKg: 2000, volumeM3: 10 } };

test('FLEET-1: a vehicle needs type, plate, model, payload, volume, driver name and phone; specs are never inferred; plates are unique', () => {
  const ok = { type: 'Van', plateNumber: '12-3456', model: 'Hiace', color: '', payloadKg: 900, volumeM3: 6, driverName: 'Omar Saleh', driverPhone: '+962790000101' };
  assert.deepEqual(vehicleProblems(ok, []), []);
  assert.equal(vehicleProblems({ ...ok, payloadKg: null, volumeM3: 0 }, []).length, 2);
  assert.equal(vehicleProblems({ ...ok, driverName: '', driverPhone: '' }, []).length, 2, 'a vehicle without a driver is never a valid configuration');
  assert.match(vehicleProblems(ok, [van]).join(' '), /already in your fleet/);
  const row = { ...buildVehicle(ok, 'P', now.toISOString()), id: '9' };
  assert.equal(normalizeVehicle(row)?.payloadKg, 900);
  assert.equal(normalizeVehicle(row)?.driverName, 'Omar Saleh');
  assert.equal(normalizeVehicle({ ...row, payloadKg: undefined }), null, 'a vehicle without specs is never offered');
});

test('FLEET-2 (Phase 1): the predefined vehicle is the oldest active one that also has a driver on file', () => {
  assert.equal(predefinedVehicle([]), null, 'no vehicle configured yet');
  const noDriver = { ...van, id: 'v3', driverName: '', createdAt: '2026-11-01T00:00:00.000Z' };
  assert.equal(predefinedVehicle([noDriver]), null, 'an active vehicle with no driver saved is not a valid configuration');
  assert.equal(predefinedVehicle([truck, van])?.id, 'v1', 'the oldest fully-configured active vehicle wins, deterministically');
  assert.equal(predefinedVehicle([{ ...van, active: false }]), null, 'an inactive vehicle is never the predefined one');
});

test('MATCH-1: only free vehicles that carry the cargo match; unknown cargo is flagged, not guessed', () => {
  const m = matchVehicles(shipment, [van, truck], [], '2026-12-10T08:00');
  assert.deepEqual(m.candidates.map((v) => v.id), ['v2']);
  const busy = [{ recordType: 'shipment', id: 's9', status: 'assigned', trip: { vehicleId: 'v2', scheduledPickupAt: '2026-12-10T12:00:00Z' } }];
  const none = matchVehicles(shipment, [van, truck], busy, '2026-12-10T08:00');
  assert.equal(none.candidates.length, 0);
  assert.match(none.reason, /No free vehicle can carry/);
  assert.equal(matchVehicles(shipment, [van, truck], busy, '2026-12-11T08:00').candidates.length, 1, 'other day is free');
  const unknown = matchVehicles({ ...shipment, cargo: null }, [van], [], '2026-12-10T08:00');
  assert.equal(unknown.cargoKnown, false);
  assert.equal(unknown.candidates.length, 1);
  assert.equal(cargoProblem(5, null), 'Enter both the cargo weight and volume, or leave both empty.');
  assert.equal(cargoProblem(null, null), '');
});

test('TRIP-1: accept reserves a matching vehicle; decline needs a reason; only pending shipments of this provider', () => {
  const m = matchVehicles(shipment, [van, truck], [], '2026-12-10T08:00');
  assert.equal(acceptProblem(shipment, 'P', truck, m), '');
  assert.match(acceptProblem(shipment, 'P', van, m), /not free or cannot carry/);
  assert.match(acceptProblem(shipment, 'Q', truck, m), /not assigned to your company/);
  assert.match(acceptProblem({ ...shipment, trip: buildTrip(truck, '2026-12-10T08:00', now.toISOString()) }, 'P', truck, m), /already accepted/);
  assert.match(declineProblem(shipment, 'P', ' '), /Give a reason/);
  assert.equal(declineProblem(shipment, 'P', 'No vehicle that day'), '');
  assert.match(declineProblem({ ...shipment, status: 'assigned' }, 'P', 'x'), /Only a pending/);
});

test('REPLAN-1: a change of day waits for the customer; the same day applies at once and closes the exception', () => {
  const open = { ...shipment, status: 'in_transit', estimatedDeliveryAt: '2026-12-10T15:00:00Z', exception: { reason: 'Road closed', resolved: false }, trackingHistory: [] };
  assert.match(replanProblem({ ...open, exception: null }, 'P', '2026-12-11T09:00', 'x', now), /open exception/);
  assert.match(replanProblem(open, 'P', '2026-12-11T09:00', '', now), /Explain/);
  assert.equal(replanProblem(open, 'P', '2026-12-11T09:00', 'New route', now), '');
  const material = buildReplan(open, '2026-12-11T09:00:00Z', null, 'New route', now.toISOString());
  assert.equal(material.material, true);
  assert.equal(material.status, 'awaiting-customer');
  const waiting = { ...open, replan: material };
  assert.match(replanProblem(waiting, 'P', '2026-12-12T09:00', 'x', now), /already waiting/);
  assert.equal(replanResponseProblem(waiting, 'C'), '');
  assert.match(replanResponseProblem(waiting, 'X'), /does not belong/);
  const sameDay = buildReplan(open, '2026-12-10T18:00:00Z', 'v2', 'Other van', now.toISOString());
  assert.equal(sameDay.material, false);
  const patch = applyReplan(open, sameDay, 'provider', now.toISOString());
  assert.equal((patch['exception'] as { resolved: boolean }).resolved, true);
  assert.equal(patch['estimatedDeliveryAt'], '2026-12-10T18:00:00.000Z');
});

test('SETTLE-1: delivered legs once each; unquoted, changed or payer-less legs are held; settled legs are not charged again', () => {
  const rows = [
    { recordType: 'contract', id: 'k1', feePerLeg: 10, feePayer: 'customer' },
    { recordType: 'contract', id: 'k2', feePerLeg: 12, feePayer: 'supplier' },
    { recordType: 'shipment', id: 'a', status: 'delivered', deliveryProviderCompanyId: 'P', contractId: 'k1', deliveryFee: 10, feePayer: 'customer', quoteStatus: 'quoted' },
    { recordType: 'shipment', id: 'a', status: 'delivered', deliveryProviderCompanyId: 'P', contractId: 'k1', deliveryFee: 10, feePayer: 'customer', quoteStatus: 'quoted' },
    { recordType: 'shipment', id: 'b', status: 'delivered', deliveryProviderCompanyId: 'P', contractId: 'k2', deliveryFee: 12, feePayer: 'supplier', quoteStatus: 'quoted' },
    { recordType: 'shipment', id: 'c', status: 'delivered', deliveryProviderCompanyId: 'P', contractId: 'k1', deliveryFee: 15, feePayer: 'customer' },
    { recordType: 'shipment', id: 'd', status: 'delivered', deliveryProviderCompanyId: 'P', contractId: 'k1', deliveryFee: null, quoteStatus: 'pending' },
    { recordType: 'shipment', id: 'e', status: 'in_transit', deliveryProviderCompanyId: 'P', contractId: 'k1', deliveryFee: 10 },
    { recordType: 'shipment', id: 'f', status: 'delivered', deliveryProviderCompanyId: 'Q', contractId: 'k1', deliveryFee: 10 },
  ];
  const st = settlementStatement(rows, 'P');
  assert.deepEqual(st.lines.map((l) => `${l.shipmentId}:${l.status}`), ['a:ready', 'b:ready', 'c:held', 'd:held']);
  assert.equal(st.readyTotal, 22);
  assert.deepEqual(st.byPayer, { customer: 10, supplier: 12 });
  const rec = buildSettlement(st, 'P', 'admin1', now.toISOString())!;
  assert.deepEqual(rec['shipmentIds'], ['a', 'b']);
  assert.equal(rec['mock'], true);
  const after = settlementStatement([...rows, { ...rec, id: 'z' }], 'P');
  assert.deepEqual(after.lines.filter((l) => l.status === 'settled').map((l) => l.shipmentId), ['a', 'b']);
  assert.equal(buildSettlement(after, 'P', 'admin1', now.toISOString()), null, 'nothing left to settle: no duplicate record');
});
