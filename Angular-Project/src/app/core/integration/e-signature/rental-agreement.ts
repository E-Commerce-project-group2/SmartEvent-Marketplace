/**
 * Rental agreement e-signature (simple electronic signature: typed name + explicit consent + a SHA-256 digest of the exact text shown).
 *
 * What it is NOT: a qualified or advanced electronic signature, identity verification, or tamper-proof storage. The record sits on the
 * rental in MockAPI, which anyone with the URL can edit; the digest only lets the team check later that the stored text was not changed.
 */
export const AGREEMENT_VERSION = 'rental-agreement-v1';
const NAMED_AGREEMENT_VERSION = 'rental-agreement-v2';
export const DAILY_RATE_AGREEMENT_VERSION = 'rental-agreement-v3';
export const DRAWN_RENTAL_AGREEMENT_VERSION = 'rental-agreement-v4';
const AGREEMENT_VERSIONS = [AGREEMENT_VERSION, NAMED_AGREEMENT_VERSION, DAILY_RATE_AGREEMENT_VERSION, DRAWN_RENTAL_AGREEMENT_VERSION];

export interface AgreementRental {
  id: string;
  rentalNumber: string;
  customerId: string;
  companyId: string;
  productSnapshot: { name: string };
  quantity: number;
  period: { startDate: string; endDate: string };
  pricing?: { total: number; currency: string; deposit?: number; lateFeePerDay?: number; unitPricePerDay?: number };
}

export interface RentalAgreementSignature {
  version: string;
  /** SHA-256 (hex) of the exact agreement text the customer saw. */
  textDigest: string;
  supplierName?: string;
  signedText?: string;
  signedName: string;
  signedByUserId: string;
  signedAt: string;
  consent: true;
  method: 'typed-name' | 'drawn';
  image?: string;
}

const money = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(3) : 'not stated');

/** Deterministic text: the same rental always gives the same agreement, so its digest can be checked later. */
export function agreementText(r: AgreementRental, companyName: string, customerName?: string, signedVersion?: string): string {
  const dailyRate = r.pricing?.unitPricePerDay;
  const hasDailyRate = typeof dailyRate === 'number' && Number.isFinite(dailyRate) && dailyRate >= 0;
  const version = signedVersion ?? (customerName ? DRAWN_RENTAL_AGREEMENT_VERSION : AGREEMENT_VERSION);
  const usesDailyRate = version === DAILY_RATE_AGREEMENT_VERSION || (version === DRAWN_RENTAL_AGREEMENT_VERSION && hasDailyRate);
  const currency = r.pricing?.currency ?? 'JOD';
  const deposit = r.pricing?.deposit ?? 0;
  return [
    `Rental agreement ${r.rentalNumber} (${version})`,
    `Supplier: ${customerName ? companyName : companyName + ' (company ' + r.companyId + ')'}`,
    customerName ? `Customer: ${customerName}` : `Customer account: ${r.customerId}`,
    `Item: ${r.productSnapshot.name} x ${r.quantity}`,
    `Period: ${r.period.startDate} to ${r.period.endDate}`,
    `Total: ${money(r.pricing?.total)} ${currency}` +
      (usesDailyRate && deposit > 0 ? ` (includes a refundable deposit of ${money(deposit)} ${currency})` : ''),
    ...(usesDailyRate
      ? [`Each day of late return is charged at the daily rental rate agreed here: ${money(dailyRate)} ${currency} per unit per day, multiplied by the quantity rented.`]
      : [`Refundable deposit: ${money(r.pricing?.deposit)} JOD`, `Late return fee per day: ${money(r.pricing?.lateFeePerDay)} JOD`]),
    'The customer returns the items on the end date in the condition received, apart from normal wear.',
    'Damage found at the return check may be charged against the deposit as recorded by the supplier.',
    ...(version === DRAWN_RENTAL_AGREEMENT_VERSION ? [] : ['Payments in this application are simulated; no real money is charged.']),
  ].join('\n');
}

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

export function signatureProblem(typedName: string, accountName: string, consent: boolean, existing: RentalAgreementSignature | null | undefined, rentalStatus: string): string {
  if (existing) return 'This agreement is already signed.';
  if (['cancelled', 'rejected', 'returned', 'completed'].includes(rentalStatus)) return 'This rental can no longer be signed.';
  if (!consent) return 'Tick the box to confirm you agree to the terms.';
  const typed = normalize(typedName);
  if (typed.length < 3) return 'Type your full name to sign.';
  if (!accountName.trim() || typed !== normalize(accountName)) return 'Type your full name exactly as it appears on your account.';
  return '';
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildSignature(text: string, typedName: string, userId: string, at: string, supplierName?: string, image?: string): Promise<RentalAgreementSignature> {
  const version = AGREEMENT_VERSIONS.find(candidate => text.split('\n', 1)[0].endsWith(`(${candidate})`));
  if (!version || (version === DRAWN_RENTAL_AGREEMENT_VERSION && !image)) throw new Error('Draw your signature to sign this agreement.');
  return { ...(supplierName ? { supplierName, signedText: text } : {}), version, textDigest: await sha256Hex(text), signedName: typedName.trim().replace(/\s+/g, ' '), signedByUserId: userId, signedAt: at, consent: true, method: image ? 'drawn' : 'typed-name', ...(image ? { image } : {}) };
}

/** True when the stored signature still matches the agreement text (the rental terms were not edited after signing). */
export async function signatureMatches(sig: RentalAgreementSignature, text: string): Promise<boolean> {
  return AGREEMENT_VERSIONS.includes(sig.version) && sig.textDigest === (await sha256Hex(text));
}
