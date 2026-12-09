import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookingRecord } from '../models/booking.model';
import { prepareCustomerExecutionDecision, prepareProviderExecutionUpdate } from './booking-execution-rules';

const booking: BookingRecord = {
  id: 'booking-1', bookingNumber: 'BKG-1', customerId: 'customer-1', companyId: 'company-1', serviceId: 'service-1',
  serviceType: 'service', serviceSnapshot: { name: 'Planner' }, eventType: 'Conference',
  schedule: { date: '2027-04-10', startTime: '10:00', endTime: '12:00' }, guests: 50,
  package: { id: '', name: 'No package' }, menuSelection: [], location: { address: 'Amman', city: 'Amman' }, notes: '',
  pricing: { base: 100, extras: [], total: 100, currency: 'JOD' }, status: 'confirmed', statusHistory: [], paymentId: null, createdAt: '',
};

test('provider can advance through setup and work but cannot complete customer confirmation', () => {
  const setup = prepareProviderExecutionUpdate(booking, 'company-1', 'provider-1', 'setup', 'Preparing the venue', [], '2027-04-09T09:00:00Z');
  assert.equal(setup?.execution?.status, 'setup');
  const working = prepareProviderExecutionUpdate({ ...booking, execution: setup?.execution }, 'company-1', 'provider-1', 'in_progress', '', [], '2027-04-10T10:00:00Z');
  assert.equal(working?.execution?.status, 'in_progress');
  assert.equal(prepareProviderExecutionUpdate({ ...booking, execution: working?.execution }, 'company-1', 'provider-1', 'completed', '', [], ''), null);
});

test('requires secure evidence links before submitting completion for customer review', () => {
  const working = { ...booking, execution: { status: 'in_progress' as const, updatedAt: '', history: [] } };
  assert.equal(prepareProviderExecutionUpdate(working, 'company-1', 'provider-1', 'awaiting_customer', '', [], ''), null);
  assert.equal(prepareProviderExecutionUpdate(working, 'company-1', 'provider-1', 'awaiting_customer', '', ['http://example.com/proof'], ''), null);
  const result = prepareProviderExecutionUpdate(working, 'company-1', 'provider-1', 'awaiting_customer', 'Work finished', ['https://example.com/proof'], '2027-04-10T12:00:00Z');
  assert.equal(result?.execution?.status, 'awaiting_customer');
});

test('only the assigned company can update its confirmed booking execution', () => {
  assert.equal(prepareProviderExecutionUpdate(booking, 'other-company', 'provider-1', 'setup', '', [], ''), null);
  assert.equal(prepareProviderExecutionUpdate({ ...booking, status: 'pending' }, 'company-1', 'provider-1', 'setup', '', [], ''), null);
});

test('customer confirmation completes the booking only after evidence is submitted', () => {
  const awaiting = { ...booking, execution: { status: 'awaiting_customer' as const, updatedAt: '', history: [{ status: 'awaiting_customer' as const, at: '', byUserId: 'provider-1', note: '', evidenceUrls: ['https://example.com/proof'] }] } };
  const complete = prepareCustomerExecutionDecision(awaiting, 'customer-1', 'confirm', '', '2027-04-10T13:00:00Z');
  assert.equal(complete?.status, 'completed');
  assert.equal(complete?.execution?.status, 'completed');
  assert.equal(prepareCustomerExecutionDecision(awaiting, 'other-customer', 'confirm', '', ''), null);
});

test('customer dispute leaves the booking open and records the issue', () => {
  const awaiting = { ...booking, execution: { status: 'awaiting_customer' as const, updatedAt: '', history: [{ status: 'awaiting_customer' as const, at: '', byUserId: 'provider-1', note: '', evidenceUrls: ['https://example.com/proof'] }] } };
  const result = prepareCustomerExecutionDecision(awaiting, 'customer-1', 'dispute', 'Photos are missing', '2027-04-10T13:00:00Z');
  assert.equal(result?.status, undefined);
  assert.equal(result?.execution?.status, 'disputed');
  assert.equal(result?.execution?.history.at(-1)?.note, 'Photos are missing');
});
