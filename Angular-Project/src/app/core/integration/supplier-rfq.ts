import type { QuoteRequest, SupplierQuote } from '../../features/customer/events/models/quote-request.model';

/**
 * Supplier side of the RFQ cycle (DFD O35–O38, SP12–SP13, AD26). Pure rules, no HTTP.
 * The customer side (create the request, accept a quote or ask for a revision) stays in Marwa's QuoteRequestService.
 * A supplier never edits a sent quote: a new offer is a new version, so the customer always sees what was offered.
 */

export type SupplierRfqStatus = 'awaiting-quote' | 'quoted' | 'revision-requested' | 'awarded-to-you' | 'awarded-other' | 'closed' | 'expired';

export interface QuoteDraftLine {
  itemId: string;
  offeredQuantity: number;
  unitPrice: number;
}

export interface QuoteDraft {
  lines: QuoteDraftLine[];
  terms: string;
  validUntil: string; // ISO date
}

export const MAX_TERMS = 1000;

/** Requests addressed to this company, newest first. */
export function rfqsForSupplier(requests: readonly QuoteRequest[], companyId: string): QuoteRequest[] {
  return requests
    .filter((r) => Array.isArray(r.supplierIds) && r.supplierIds.map(String).includes(String(companyId)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function myQuotes(request: QuoteRequest, companyId: string): SupplierQuote[] {
  return (request.quotes ?? []).filter((q) => String(q.companyId) === String(companyId)).sort((a, b) => a.version - b.version);
}

export function latestQuote(request: QuoteRequest, companyId: string): SupplierQuote | null {
  const mine = myQuotes(request, companyId);
  return mine.length ? mine[mine.length - 1] : null;
}

export function supplierStatus(request: QuoteRequest, companyId: string, now = Date.now()): SupplierRfqStatus {
  const accepted = request.acceptedQuoteId ? (request.quotes ?? []).find((q) => q.id === request.acceptedQuoteId) : null;
  if (request.status === 'awarded' || accepted) return accepted && String(accepted.companyId) === String(companyId) ? 'awarded-to-you' : 'awarded-other';
  if (request.status === 'closed') return 'closed';
  if (!(Date.parse(request.expiresAt) > now)) return 'expired';
  const last = latestQuote(request, companyId);
  if (!last) return 'awaiting-quote';
  return last.revisionRequest ? 'revision-requested' : 'quoted';
}

/** Why a quote cannot be sent now, or '' when it can. */
export function canQuoteProblem(request: QuoteRequest, companyId: string, now = Date.now()): string {
  if (!rfqsForSupplier([request], companyId).length) return 'This request was not sent to your company.';
  const status = supplierStatus(request, companyId, now);
  if (status === 'awarded-to-you' || status === 'awarded-other') return 'This request has already been awarded.';
  if (status === 'closed') return 'The customer closed this request.';
  if (status === 'expired') return 'This request has expired.';
  return '';
}

/** Checks a draft against the request. Returns field errors; empty object means valid. */
export function quoteDraftErrors(request: QuoteRequest, draft: QuoteDraft, now = Date.now()): Record<string, string> {
  const errors: Record<string, string> = {};
  const lines = draft.lines.filter((l) => l.offeredQuantity > 0);
  if (!lines.length) errors['lines'] = 'Offer at least one requested item.';
  for (const line of draft.lines) {
    const asked = request.items.find((i) => i.itemId === line.itemId);
    if (!asked) { errors['lines'] = 'An offered item is not part of the request.'; continue; }
    if (line.offeredQuantity === 0) continue;
    if (!Number.isInteger(line.offeredQuantity) || line.offeredQuantity < 1) errors[`qty-${line.itemId}`] = 'Enter a whole quantity of at least 1.';
    else if (line.offeredQuantity > asked.quantity) errors[`qty-${line.itemId}`] = 'You cannot offer more than the customer asked for.';
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) errors[`price-${line.itemId}`] = 'Enter a price of 0 or more.';
  }
  const terms = draft.terms.trim();
  if (!terms) errors['terms'] = 'Describe your terms (deposit, delivery, cancellation).';
  else if (terms.length > MAX_TERMS) errors['terms'] = `Terms can be at most ${MAX_TERMS} characters.`;
  const until = Date.parse(draft.validUntil);
  if (!(until > now)) errors['validUntil'] = 'The offer must be valid until a future date.';
  else if (until > Date.parse(request.expiresAt)) errors['validUntil'] = 'The offer cannot be valid after the request expires.';
  return errors;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Builds the next version of this company's quote. Throws if the draft or the request state is invalid. */
export function buildSupplierQuote(request: QuoteRequest, companyId: string, draft: QuoteDraft, now = new Date()): SupplierQuote {
  const problem = canQuoteProblem(request, companyId, now.getTime());
  if (problem) throw new Error(problem);
  const errors = quoteDraftErrors(request, draft, now.getTime());
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  const version = (latestQuote(request, companyId)?.version ?? 0) + 1;
  const items = draft.lines
    .filter((l) => l.offeredQuantity > 0)
    .map((l) => {
      const asked = request.items.find((i) => i.itemId === l.itemId)!;
      return { itemId: l.itemId, name: asked.name, offeredQuantity: l.offeredQuantity, unit: asked.unit, unitPrice: round(l.unitPrice), subtotal: round(l.offeredQuantity * l.unitPrice) };
    });
  return {
    id: `q${request.id}-${companyId}-v${version}`,
    rfqId: String(request.id),
    companyId: String(companyId),
    version,
    items,
    currency: 'JOD',
    terms: draft.terms.trim(),
    revisionRequest: null,
    createdAt: now.toISOString(),
    validUntil: new Date(draft.validUntil).toISOString(),
  };
}

export const quoteTotal = (q: SupplierQuote): number => round(q.items.reduce((s, i) => s + i.subtotal, 0));

/** Admin overview numbers for one request. */
export function rfqSummary(request: QuoteRequest, now = Date.now()) {
  const quotes = request.quotes ?? [];
  const responders = new Set(quotes.map((q) => String(q.companyId)));
  const expired = request.status === 'open' && !(Date.parse(request.expiresAt) > now);
  return {
    invited: request.supplierIds?.length ?? 0,
    responded: responders.size,
    versions: quotes.length,
    openRevisions: quotes.filter((q) => q.revisionRequest && !quotes.some((o) => o.companyId === q.companyId && o.version > q.version)).length,
    state: request.status === 'open' && expired ? 'expired' : request.status,
  };
}
