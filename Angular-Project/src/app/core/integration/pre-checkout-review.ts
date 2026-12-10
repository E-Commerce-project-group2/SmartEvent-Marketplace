/**
 * AI pre-checkout review (DFD C48, a proposed enhancement). The hard checks (stock, dates, published items) stay in
 * CartCheckoutService.quote and block checkout. This adds ADVISORY findings only: computed here in TypeScript from the quote, never
 * by a model, and the customer can ignore all of them. The optional assistant explanation suggests next steps for these findings.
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

/** Suggest steps the customer can take using the findings and the existing checkout controls. */
export function reviewPrompt(findings: readonly ReviewFinding[]): string {
  const nextSteps: Record<string, string> = {
    'no-event': 'In the Event column, open Add to event and select the event. Leave No event selected for an item outside an event.',
    'short-notice': 'If you can change the dates, open the product from the shopping cart, choose a later From date, and replace the old rental line.',
    'most-stock': 'Use Back to shopping cart and lower Quantity on the relevant line if you need fewer units.',
    'buy-and-rent': 'If you only need one option, use Back to shopping cart, then Remove item on the unwanted Purchase or Rental line.',
    'multi-supplier': 'Review which items each supplier will handle before continuing.',
    deposit: 'Check the refundable deposit shown in the checkout totals before continuing.',
  };
  const notes = findings.map(finding => {
    const step = nextSteps[finding.code];
    return '- ' + finding.message + (step ? ' Suggested step: ' + step : '');
  }).join('\n');
  return 'Help the customer decide what to do next for these checkout findings. Use the suggested steps and skip repeating the notes. ' +
    'Name the exact interface controls from the suggested steps. Keep their labels unchanged, omit introductions, and write at most three short steps in plain text, one step per line. Do not invent prices, dates, requirements or guarantees, and do not take any action.\n' + notes;
}
