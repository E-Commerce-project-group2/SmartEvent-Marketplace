/**
 * Drawn signature for delivery contracts: the signer draws on a canvas, ticks the consent box, and the record keeps the picture,
 * the account that signed, the time, and a SHA-256 digest of the exact contract text shown.
 *
 * What it is NOT: a qualified or advanced electronic signature, identity verification, or tamper-proof storage. The record sits on
 * the contract in MockAPI, which anyone with the URL can edit; the digest only lets the team check later that the terms were not changed.
 * Only the final still picture (PNG) is stored. Pen speed, pressure and timing are never recorded, so it is not biometric data.
 */
import { sha256Hex } from './rental-agreement';

export const CONTRACT_TEXT_VERSION = 'delivery-contract-v1';
export const TWO_DECIMAL_CONTRACT_VERSION = 'delivery-contract-v2';
/**
 * DEL-01 (approved by Tariq): v2 plus one line saying the delivery fee is settled outside the application.
 * New contracts are signed on this version. v1 and v2 texts never change, so contracts already signed on them stay valid.
 */
export const SETTLEMENT_CONTRACT_VERSION = 'delivery-contract-v3';
/** Every contract text version, newest first. */
const CONTRACT_VERSIONS = [SETTLEMENT_CONTRACT_VERSION, TWO_DECIMAL_CONTRACT_VERSION, CONTRACT_TEXT_VERSION];

/** The version written in the first line of a contract text ("Delivery contract (v...)"); v1 when it is not one we know. */
function versionOfText(text: string): string {
  return CONTRACT_VERSIONS.find(version => text.startsWith(`Delivery contract (${version})\n`)) ?? CONTRACT_TEXT_VERSION;
}
/** A small canvas drawing is a few KB; anything bigger is refused so MockAPI rows stay small. */
export const MAX_SIGNATURE_LENGTH = 60_000;
/** Fewer drawn points than this is a dot or a slip, not a signature. */
export const MIN_SIGNATURE_POINTS = 10;

/** What the signature pad emits: the PNG data URL ('' when cleared) and how many points were drawn. */
export interface SignatureDrawing { image: string; points: number }

export interface DrawnSignature {
  version: string;
  /** SHA-256 (hex) of the exact contract text the signer saw. */
  textDigest: string;
  /** PNG picture as a data URL (data:image/png;base64,...). */
  image: string;
  signedName: string;
  signedByUserId: string;
  signedAt: string;
  consent: true;
  method: 'drawn';
}

export interface ContractTerms {
  supplierCompanyId: string;
  deliveryProviderCompanyId: string;
  serviceAreas: readonly string[];
  feePerLeg: number | null;
  feePayer: 'customer' | 'supplier' | null;
  supplierSignature?: Pick<DrawnSignature, 'version'>;
}

/** Deterministic text: the same terms always give the same text, so the digest can be checked later. Ids only, so a renamed company does not break it. */
export function deliveryContractText(t: ContractTerms, version = signedVersion(t)): string {
  const twoDecimals = version === TWO_DECIMAL_CONTRACT_VERSION || version === SETTLEMENT_CONTRACT_VERSION;
  return [
    `Delivery contract (${version})`,
    `Supplier company: ${t.supplierCompanyId}`,
    `Delivery provider company: ${t.deliveryProviderCompanyId}`,
    `Governorates covered: ${[...t.serviceAreas].join(', ') || 'none'}`,
    `Fee per leg: ${t.feePerLeg === null ? 'to be quoted by the provider' : `${t.feePerLeg.toFixed(twoDecimals ? 2 : 3)} JOD`}`,
    `Fee paid by: ${t.feePayer ?? 'customer'}`,
    'The provider collects the items from the supplier and delivers them to the customer address, and collects rental returns.',
    'Each leg (delivery or return) is requested by the supplier and tracked in the application.',
    'Either party can end an active contract with a written reason; shipments already requested are still completed.',
    // v3 only: the application does not move the delivery fee between the two companies
    ...(version === SETTLEMENT_CONTRACT_VERSION
      ? ['Delivery fees are not collected or paid out in this application; the supplier and the delivery provider settle them directly, outside the application.']
      : []),
    'Payments in this application are simulated; no real money is charged.',
  ].join('\n');
}

/** The version the supplier signed (so the text is rebuilt exactly as it was signed); v1 for contracts without a known one. */
function signedVersion(t: ContractTerms): string {
  const version = t.supplierSignature?.version ?? '';
  return CONTRACT_VERSIONS.includes(version) ? version : CONTRACT_TEXT_VERSION;
}

const PNG_PREFIX = 'data:image/png;base64,';

export function drawnSignatureProblem(image: string, points: number, consent: boolean): string {
  if (!consent) return 'Tick the box to confirm you agree to the terms.';
  if (!image || points < MIN_SIGNATURE_POINTS) return 'Draw your signature in the box.';
  if (!image.startsWith(PNG_PREFIX)) return 'The signature picture is not valid. Clear it and draw again.';
  if (image.length > MAX_SIGNATURE_LENGTH) return 'The signature picture is too large. Clear it and draw a simpler signature.';
  return '';
}

export async function buildDrawnSignature(text: string, image: string, signedName: string, userId: string, at: string): Promise<DrawnSignature> {
  const version = versionOfText(text);
  return { version, textDigest: await sha256Hex(text), image, signedName: signedName.trim(), signedByUserId: String(userId), signedAt: at, consent: true, method: 'drawn' };
}

/** A stored signature, or null when the record has none or it is malformed (never trusted blindly). */
export function normalizeDrawnSignature(v: unknown): DrawnSignature | null {
  const r = v as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || r['method'] !== 'drawn' || r['consent'] !== true) return null;
  const text = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
  if (!text('image').startsWith(PNG_PREFIX) || !text('textDigest') || !text('signedByUserId') || !text('signedAt')) return null;
  return { version: text('version'), textDigest: text('textDigest'), image: text('image'), signedName: text('signedName'), signedByUserId: text('signedByUserId'), signedAt: text('signedAt'), consent: true, method: 'drawn' };
}

/** True when the stored signature still matches the contract terms (they were not edited after signing). */
export async function drawnSignatureMatches(sig: DrawnSignature, text: string): Promise<boolean> {
  return CONTRACT_VERSIONS.includes(sig.version) &&
    text.startsWith(`Delivery contract (${sig.version})\n`) && sig.textDigest === (await sha256Hex(text));
}

/**
 * The same comparison as drawnSignatureMatches(), broken out into why it failed: a signature from an earlier
 * CONTRACT_TEXT_VERSION ('outdated-version') never matches the current template even when nothing about the
 * supplier's and provider's agreed terms changed - that is legacy data from before a template revision, not evidence
 * of edited terms. Only 'changed' (same version, different digest) means the terms themselves differ from what was
 * signed. Display-only: the accept/sign flow keeps using drawnSignatureMatches(), which must stay exact.
 */
export async function checkDrawnSignature(sig: DrawnSignature, text: string): Promise<'match' | 'outdated-version' | 'changed'> {
  // compare against the version the signature was made on (it used to compare against v1 only,
  // so every correctly signed v2 contract was shown as "signed under an earlier template")
  if (!CONTRACT_VERSIONS.includes(sig.version) || versionOfText(text) !== sig.version) return 'outdated-version';
  return sig.textDigest === (await sha256Hex(text)) ? 'match' : 'changed';
}
