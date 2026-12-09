export interface MockRefund {
  amount: number;
  reason?: string;
  at?: string;
  refType?: 'order' | 'rental';
  refId?: string;
}

interface RefundablePayment {
  provider?: string;
  amount: number;
  status: string;
  refunds?: MockRefund[];
}

export function refundMockPayment<T extends RefundablePayment>(
  payment: T | null | undefined, type: 'order' | 'rental', refId: string, reason: string, at: string, requestedAmount?: number,
): T | undefined {
  if (!payment || (payment.provider && payment.provider !== 'mock') ||
      !['paid', 'partially_refunded'].includes(payment.status) ||
      !Number.isFinite(payment.amount) || payment.amount < 0) return undefined;

  const refunds = payment.refunds ?? [];
  const alreadyRefunded = refunds.reduce((sum, item) =>
    Number.isFinite(item.amount) && item.amount > 0 ? sum + Math.round(item.amount * 1000) : sum, 0);
  const outstanding = Math.max(0, Math.round(payment.amount * 1000) - alreadyRefunded);
  const amount = requestedAmount === undefined ? outstanding
    : Math.min(outstanding, Number.isFinite(requestedAmount) ? Math.round(requestedAmount * 1000) : 0);
  if (requestedAmount !== undefined && amount <= 0) return undefined;

  return {
    ...payment,
    status: amount === outstanding ? 'refunded' : 'partially_refunded',
    refunds: amount > 0 ? [...refunds, { amount: amount / 1000, reason, at, refType: type, refId }] : refunds,
  };
}
