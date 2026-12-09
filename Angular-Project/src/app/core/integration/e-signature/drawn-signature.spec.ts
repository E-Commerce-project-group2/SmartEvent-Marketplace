import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeContract } from '../delivery-cycle';
import { MAX_SIGNATURE_LENGTH, buildDrawnSignature, deliveryContractText, drawnSignatureMatches, drawnSignatureProblem, normalizeDrawnSignature } from './drawn-signature';

const terms = { supplierCompanyId: '1', deliveryProviderCompanyId: '11', serviceAreas: ['Amman', 'Zarqa'], feePerLeg: 5, feePayer: 'customer' as const };
const png = 'data:image/png;base64,iVBORw0KGgo=';

test('SIG-1 the contract text is deterministic and states the terms', () => {
  const a = deliveryContractText(terms);
  assert.equal(a, deliveryContractText({ ...terms }));
  assert.match(a, /Supplier company: 1/);
  assert.match(a, /Delivery provider company: 11/);
  assert.match(a, /Governorates covered: Amman, Zarqa/);
  assert.match(a, /Fee per leg: 5\.000 JOD/);
  assert.match(deliveryContractText({ ...terms, feePerLeg: null, feePayer: null }), /to be quoted.*\n.*Fee paid by: customer/);
});

test('SIG-2 signing needs consent and a real drawing', () => {
  assert.equal(drawnSignatureProblem(png, 40, true), '');
  assert.match(drawnSignatureProblem(png, 40, false), /Tick/);
  assert.match(drawnSignatureProblem('', 0, true), /Draw/);
  assert.match(drawnSignatureProblem(png, 3, true), /Draw/);
  assert.match(drawnSignatureProblem('data:image/jpeg;base64,xx', 40, true), /not valid/);
  assert.match(drawnSignatureProblem(png + 'A'.repeat(MAX_SIGNATURE_LENGTH), 40, true), /too large/);
});

test('SIG-3 a signature matches its terms and detects changed terms', async () => {
  const sig = await buildDrawnSignature(deliveryContractText(terms), png, ' Omar Haddad ', '11', '2026-12-09T10:00:00Z');
  assert.equal(sig.method, 'drawn');
  assert.equal(sig.signedName, 'Omar Haddad');
  assert.equal(await drawnSignatureMatches(sig, deliveryContractText(terms)), true);
  assert.equal(await drawnSignatureMatches(sig, deliveryContractText({ ...terms, feePerLeg: 6 })), false);
});

test('SIG-4 stored signatures are normalized; malformed ones are dropped', async () => {
  const sig = await buildDrawnSignature('x', png, 'A B', 'u1', '2026-12-09T10:00:00Z');
  assert.deepEqual(normalizeDrawnSignature(sig), sig);
  assert.equal(normalizeDrawnSignature({ ...sig, image: 'javascript:alert(1)' }), null);
  assert.equal(normalizeDrawnSignature({ ...sig, consent: false }), null);
  assert.equal(normalizeDrawnSignature(null), null);
});

test('SIG-5 contracts keep their signatures; older contracts without them stay valid', async () => {
  const sig = await buildDrawnSignature(deliveryContractText(terms), png, 'A B', '5', '2026-12-09T10:00:00Z');
  const row = { id: '20', recordType: 'contract', ...terms, status: 'proposed', createdAt: '2026-12-09T10:00:00Z', supplierSignature: sig, providerSignature: { method: 'drawn' } };
  const c = normalizeContract(row)!;
  assert.deepEqual(c.supplierSignature, sig);
  assert.equal(c.providerSignature, undefined);
  const old = normalizeContract({ id: '15', recordType: 'contract', supplierCompanyId: '1', deliveryProviderCompanyId: '11', status: 'active', serviceAreas: ['Amman'], feePerLeg: null, feePayer: null })!;
  assert.equal(old.status, 'active');
  assert.equal(old.supplierSignature, undefined);
  // a contract read from the API produces the same text the supplier signed
  assert.equal(await drawnSignatureMatches(sig, deliveryContractText(c)), true);
});
