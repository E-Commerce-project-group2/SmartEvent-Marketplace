import type { DeliveryContract } from './delivery-cycle';

/**
 * Delivery reports (DFD SP69 for a provider, AD41 / AD30–AD36 for the admin). Pure counts over /deliveries shipment records.
 * Fees are only summed when the leg was quoted; unquoted legs are counted separately, never as 0. Failed and cancelled
 * legs are left out of both, so a re-requested shipment is not counted twice. No GPS or timing data is invented.
 */
export interface DeliveryReport {
  shipments: number;
  byStatus: Record<string, number>;
  deliveryLegs: number;
  returnLegs: number;
  delivered: number;
  failed: number;
  open: number;
  openExceptions: number;
  resolvedExceptions: number;
  quotedFees: number;
  unquotedLegs: number;
}

const OPEN = ['pending', 'assigned', 'picked_up', 'in_transit'];

export function deliveryReport(rows: readonly Record<string, unknown>[]): DeliveryReport {
  const shipments = rows.filter((r) => r['recordType'] === 'shipment');
  const byStatus: Record<string, number> = {};
  let quoted = 0;
  let unquoted = 0;
  let openEx = 0;
  let doneEx = 0;
  for (const s of shipments) {
    const status = String(s['status'] ?? 'unknown');
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    const fee = s['deliveryFee'];
    // a failed or cancelled leg is not owed: its fee is not summed and it is not an unquoted leg either (approved by Tariq)
    const stopped = status === 'failed' || status === 'cancelled';
    if (!stopped) {
      if (s['quoteStatus'] !== 'pending' && typeof fee === 'number' && Number.isFinite(fee)) quoted += Math.round(fee * 1000);
      else unquoted += 1;
    }
    const ex = s['exception'] as Record<string, unknown> | null | undefined;
    if (ex && typeof ex === 'object') ex['resolved'] === true ? doneEx++ : openEx++;
  }
  return {
    shipments: shipments.length,
    byStatus,
    deliveryLegs: shipments.filter((s) => s['legType'] === 'delivery').length,
    returnLegs: shipments.filter((s) => s['legType'] === 'return').length,
    delivered: byStatus['delivered'] ?? 0,
    failed: byStatus['failed'] ?? 0,
    open: OPEN.reduce((n, k) => n + (byStatus[k] ?? 0), 0),
    openExceptions: openEx,
    resolvedExceptions: doneEx,
    quotedFees: quoted / 1000,
    unquotedLegs: unquoted,
  };
}

/** Contracts that need the admin's attention: proposals waiting more than `days`, and active contracts with no shipment yet. */
export function contractAttention(contracts: readonly DeliveryContract[], rows: readonly Record<string, unknown>[], now = Date.now(), days = 7): { stale: DeliveryContract[]; unused: DeliveryContract[] } {
  const used = new Set(rows.filter((r) => r['recordType'] === 'shipment').map((r) => String(r['contractId'] ?? '')));
  return {
    stale: contracts.filter((c) => c.status === 'proposed' && now - Date.parse(c.createdAt) > days * 86_400_000),
    unused: contracts.filter((c) => c.status === 'active' && !used.has(c.id)),
  };
}

/** Shipments with an exception that is not resolved yet, oldest report first. */
export function openExceptions(rows: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return rows
    .filter((r) => r['recordType'] === 'shipment')
    .filter((r) => { const ex = r['exception'] as Record<string, unknown> | null; return !!ex && typeof ex === 'object' && ex['resolved'] !== true; })
    .sort((a, b) => String((a['exception'] as Record<string, unknown>)['reportedAt'] ?? '').localeCompare(String((b['exception'] as Record<string, unknown>)['reportedAt'] ?? '')));
}
