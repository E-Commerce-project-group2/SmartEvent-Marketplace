/**
 * AI pre-checkout review (DFD C48, a proposed enhancement). The hard checks (stock, dates, published items) stay in
 * CartCheckoutService.quote and block checkout. This adds ADVISORY findings only: computed here in TypeScript from the quote, never
 * by a model, and the customer can ignore all of them. The optional assistant explanation only rewords these findings.
 */
export interface ReviewLine {
  lineId: string;
  productId: string;
  productName: string;
  mode: 'buy' | 'rent';
  quantity: number;
  companyId: string;
  startDate: string | null;
  deposit: number;
  stockForMode: number;
}

export interface ReviewFinding { code: string; message: string; lineId?: string }

const DAY = 86_400_000;

export function preCheckoutFindings(lines: readonly ReviewLine[], eventIds: Record<string, string | null>, hasEvents: boolean, now = Date.now()): ReviewFinding[] {
  const out: ReviewFinding[] = [];
  const suppliers = new Set(lines.map((l) => l.companyId));
  if (suppliers.size > 1) out.push({ code: 'multi-supplier', message: `Your cart has items from ${suppliers.size} suppliers: each one confirms, prepares and delivers its own part separately.` });
  for (const l of lines) {
    if (l.mode === 'rent' && l.startDate) {
      const start = Date.parse(l.startDate);
      if (Number.isFinite(start) && start - now < 2 * DAY) out.push({ code: 'short-notice', lineId: l.lineId, message: `${l.productName}: the rental starts in less than 2 days. The supplier may not be able to confirm in time.` });
    }
    if (l.stockForMode > 0 && l.quantity / l.stockForMode >= 0.8) out.push({ code: 'most-stock', lineId: l.lineId, message: `${l.productName}: you are taking most of the available stock. Check the quantity.` });
    if (lines.some((o) => o !== l && o.productId === l.productId && o.mode !== l.mode) && l.mode === 'buy') {
      out.push({ code: 'buy-and-rent', lineId: l.lineId, message: `${l.productName} is in your cart both to buy and to rent. Check that this is intended.` });
    }
  }
  const deposits = Math.round(lines.reduce((s, l) => s + l.deposit, 0) * 1000) / 1000;
  if (deposits > 0) out.push({ code: 'deposit', message: `A refundable deposit of ${deposits.toFixed(3)} JOD is included. It is returned after the equipment is inspected.` });
  if (hasEvents && lines.some((l) => !eventIds[l.lineId])) out.push({ code: 'no-event', message: 'Some items are not linked to one of your events. Linking them keeps your event budget accurate.' });
  return out;
}

/** Prompt for the optional explanation. Contains only the findings, no personal data, and asks for no action. */
export function reviewPrompt(findings: readonly ReviewFinding[]): string {
  return `Explain these checkout notes to me in two or three short sentences. Do not add new facts, prices or advice, and do not take any action.\n${findings.map((f) => `- ${f.message}`).join('\n')}`;
}
