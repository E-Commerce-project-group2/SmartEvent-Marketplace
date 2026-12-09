/**
 * Supplier revenue from one paid mock payment, in JOD (financial reports, page 49 and the admin reports).
 *
 *   revenue = min(amount - deposit - refunds that are not deposit returns, amount - all refunds), never below 0
 *
 * - The rental deposit is held money, never revenue, whether or not it has been returned yet.
 * - A deposit return (a refund whose reason mentions the deposit) is not subtracted a second time.
 * - Every other refund (cancellation, early return, shorter dates) lowers revenue.
 * - Revenue never exceeds the net cash kept (amount minus everything refunded).
 * Anything that is not a paid or partially refunded JOD payment gives 0. Amounts are added in fils (1/1000 JOD).
 */
export interface RevenuePayment {
  amount: number;
  currency: string;
  status: string;
  refunds?: { amount: number; reason?: string }[];
}

const fils = (n: number) => Math.round(n * 1000);

export function paidRevenue(payment: RevenuePayment | null | undefined, deposit = 0): number {
  if (!payment || payment.currency !== 'JOD' || !['paid', 'partially_refunded'].includes(payment.status) ||
      !Number.isFinite(payment.amount)) return 0;
  const amount = fils(payment.amount);
  const held = fils(Number.isFinite(deposit) ? Math.max(0, deposit) : 0);
  let allRefunds = 0;
  let otherRefunds = 0;
  for (const refund of payment.refunds ?? []) {
    if (!Number.isFinite(refund.amount) || refund.amount <= 0) continue;
    allRefunds += fils(refund.amount);
    if (!/deposit/i.test(refund.reason ?? '')) otherRefunds += fils(refund.amount);
  }
  return Math.max(0, Math.min(amount - held - otherRefunds, amount - allRefunds)) / 1000;
}
