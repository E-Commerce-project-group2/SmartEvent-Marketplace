import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeContract } from '../delivery-cycle';
import { MAX_SIGNATURE_LENGTH, SETTLEMENT_CONTRACT_VERSION, TWO_DECIMAL_CONTRACT_VERSION, buildDrawnSignature, checkDrawnSignature, deliveryContractText, drawnSignatureMatches, drawnSignatureProblem, normalizeDrawnSignature } from './drawn-signature';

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

// Regression (manual testing, 2026-12-10): an active, correctly signed contract showed "the terms changed after
// signing" - found to be a signature left over from an earlier CONTRACT_TEXT_VERSION, not edited terms. checkDrawnSignature()
// tells the two apart for display; drawnSignatureMatches() (SIG-3, above) must keep treating both as "no match" -
// it still gates the provider's accept/sign action and must stay exact.
test('SIG-6 checkDrawnSignature distinguishes an outdated template version from terms actually edited after signing', async () => {
  const sig = await buildDrawnSignature(deliveryContractText(terms), png, 'Omar Haddad', '11', '2026-12-09T10:00:00Z');
  assert.equal(await checkDrawnSignature(sig, deliveryContractText(terms)), 'match');
  assert.equal(await checkDrawnSignature(sig, deliveryContractText({ ...terms, feePerLeg: 6 })), 'changed');
  assert.equal(await checkDrawnSignature({ ...sig, version: 'delivery-contract-v2' }, deliveryContractText(terms)), 'outdated-version');
  // the terms-changed case must still fail drawnSignatureMatches() - that check gates the real accept/sign action
  assert.equal(await drawnSignatureMatches(sig, deliveryContractText({ ...terms, feePerLeg: 6 })), false);
});

// DEL-01 (approved by Tariq, 2026-12-12): new contracts say the delivery fee is settled outside the application (v3).
// The v1 and v2 texts must never change, or contracts already signed on them would stop matching their signature.
test('SIG-7 v3 adds the settlement line; v1 and v2 texts stay exactly as they were signed', async () => {
  const v2 = deliveryContractText(terms, TWO_DECIMAL_CONTRACT_VERSION);
  assert.equal(v2, [
    'Delivery contract (delivery-contract-v2)',
    'Supplier company: 1',
    'Delivery provider company: 11',
    'Governorates covered: Amman, Zarqa',
    'Fee per leg: 5.00 JOD',
    'Fee paid by: customer',
    'The provider collects the items from the supplier and delivers them to the customer address, and collects rental returns.',
    'Each leg (delivery or return) is requested by the supplier and tracked in the application.',
    'Either party can end an active contract with a written reason; shipments already requested are still completed.',
    'Payments in this application are simulated; no real money is charged.',
  ].join('\n'));
  assert.doesNotMatch(deliveryContractText(terms), /settle/);

  const v3 = deliveryContractText(terms, SETTLEMENT_CONTRACT_VERSION);
  assert.match(v3, /^Delivery contract \(delivery-contract-v3\)\n/);
  assert.match(v3, /Fee per leg: 5\.00 JOD/);
  assert.match(v3, /settle them directly, outside the application\.\nPayments in this application are simulated/);

  // a v3 signature is recognised, matches the rebuilt text, and is not shown as an earlier template
  const sig3 = await buildDrawnSignature(v3, png, 'Omar Haddad', '11', '2026-12-12T10:00:00Z');
  assert.equal(sig3.version, SETTLEMENT_CONTRACT_VERSION);
  assert.equal(await drawnSignatureMatches(sig3, deliveryContractText({ ...terms, supplierSignature: sig3 })), true);
  assert.equal(await checkDrawnSignature(sig3, deliveryContractText({ ...terms, supplierSignature: sig3 })), 'match');

  // a correctly signed v2 contract is a match too (it used to be shown as "signed under an earlier template")
  const sig2 = await buildDrawnSignature(v2, png, 'Omar Haddad', '11', '2026-12-10T10:00:00Z');
  assert.equal(await checkDrawnSignature(sig2, deliveryContractText({ ...terms, supplierSignature: sig2 })), 'match');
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
