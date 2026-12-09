/**
 * Admin oversight of rental deposits (DFD AD28) and mock refunds (DFD AD39). Pure rules, read-only.
 *
 * AD28 rule: the owner's inspection is required before a deposit is deducted, and no AI sets a damage charge.
 *            Disputed damage is resolved by a person (the disputes collection is not created yet, see EXTERNAL-ACTIVATION §1).
 * AD39 rule: refunds need a human decision, are idempotent and never pay out real money. An excess or duplicate refund is flagged
 *            for rejection; the admin never changes another member's payment record from here.
 */

export interface MoneyRefund { amount: number; reason?: string; at?: string }

export interface MoneyPayment {
  amount: number;
  status: string;
  provider?: string;
  refunds?: MoneyRefund[];
}

export interface DepositRental {
  id: string;
  rentalNumber?: string;
  companyId: string;
  status: string;
  payment?: MoneyPayment;
  pricing?: { deposit?: number; depositStatus?: string | null } | null;
  returnCheck?: { conditionAfter?: string; damageCharge?: number; settlement?: { depositHeld?: number; depositDeducted?: number; depositRefund?: number } } | null;
}

export interface RefundTransaction {
  kind: 'order' | 'rental';
  id: string;
  label: string;
  status: string;
  payment?: MoneyPayment | null;
}

export type DepositFlag = 'deducted-without-inspection' | 'damage-without-damaged-condition' | 'held-after-return' | 'deducted-more-than-held';

export interface DepositRow {
  id: string;
  label: string;
  companyId: string;
  status: string;
  deposit: number;
  depositStatus: string;
  inspected: boolean;
  damageCharge: number;
  deducted: number;
  refunded: number;
  flags: DepositFlag[];
}

export type RefundFlag = 'excess' | 'duplicate' | 'refund-on-active-transaction' | 'cancelled-without-refund' | 'not-mock';

export interface RefundRow {
  kind: 'order' | 'rental';
  id: string;
  label: string;
  status: string;
  paid: number;
  refunded: number;
  refunds: MoneyRefund[];
  flags: RefundFlag[];
}

const money = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function depositReview(rentals: readonly DepositRental[]): DepositRow[] {
  const rows: DepositRow[] = [];
  for (const r of rentals) {
    const deposit = num(r.pricing?.deposit);
    if (deposit <= 0) continue;
    const depositStatus = String(r.pricing?.depositStatus ?? 'unknown');
    const condition = String(r.returnCheck?.conditionAfter ?? '').trim();
    const damageCharge = num(r.returnCheck?.damageCharge);
    const settlement = r.returnCheck?.settlement;
    const deducted = num(settlement?.depositDeducted);
    const flags: DepositFlag[] = [];
    if (['forfeited', 'partially_refunded'].includes(depositStatus) && !condition) flags.push('deducted-without-inspection');
    if (damageCharge > 0 && condition !== 'Damaged') flags.push('damage-without-damaged-condition');
    if (['returned', 'completed'].includes(r.status) && depositStatus === 'held') flags.push('held-after-return');
    if (settlement && deducted > num(settlement.depositHeld)) flags.push('deducted-more-than-held');
    rows.push({
      id: r.id, label: r.rentalNumber || r.id, companyId: String(r.companyId), status: r.status, deposit, depositStatus,
      inspected: !!condition, damageCharge, deducted, refunded: num(settlement?.depositRefund), flags,
    });
  }
  return rows.sort((a, b) => b.flags.length - a.flags.length || a.label.localeCompare(b.label));
}

export function depositTotals(rows: readonly DepositRow[]): { held: number; deducted: number; refunded: number; flagged: number } {
  return {
    held: money(rows.filter((r) => r.depositStatus === 'held').reduce((s, r) => s + r.deposit, 0)),
    deducted: money(rows.reduce((s, r) => s + r.deducted, 0)),
    refunded: money(rows.reduce((s, r) => s + r.refunded, 0)),
    flagged: rows.filter((r) => r.flags.length).length,
  };
}

const ENDED = ['cancelled', 'rejected'];

export function refundOversight(transactions: readonly RefundTransaction[]): RefundRow[] {
  const rows: RefundRow[] = [];
  for (const t of transactions) {
    const p = t.payment;
    if (!p) continue;
    const refunds = (p.refunds ?? []).filter((r) => num(r.amount) > 0);
    const refunded = money(refunds.reduce((s, r) => s + r.amount, 0));
    const flags: RefundFlag[] = [];
    if (refunded > money(num(p.amount)) + 0.0005) flags.push('excess');
    const seen = new Set<string>();
    for (const r of refunds) {
      const key = `${money(r.amount)}|${(r.reason ?? '').trim().toLowerCase()}`;
      if (seen.has(key)) { flags.push('duplicate'); break; }
      seen.add(key);
    }
    // a deposit refund after a return is expected on an active rental; any other refund on a live transaction is unusual
    const unexpected = refunds.filter((r) => !/deposit/i.test(r.reason ?? ''));
    if (unexpected.length && !ENDED.includes(t.status)) flags.push('refund-on-active-transaction');
    if (ENDED.includes(t.status) && p.status === 'paid' && !refunds.length) flags.push('cancelled-without-refund');
    if (p.provider && p.provider !== 'mock') flags.push('not-mock');
    if (!refunds.length && !flags.length) continue;
    rows.push({ kind: t.kind, id: t.id, label: t.label, status: t.status, paid: money(num(p.amount)), refunded, refunds, flags });
  }
  return rows.sort((a, b) => b.flags.length - a.flags.length || a.label.localeCompare(b.label));
}
