import type { BookingExecution, BookingExecutionEntry, BookingExecutionStatus, BookingRecord } from '../models/booking.model';

export type BookingExecutionPatch = Pick<BookingRecord, 'execution'> & Partial<Pick<BookingRecord, 'status' | 'statusHistory'>>;

function safeEvidence(urls: readonly string[]): string[] | null {
  const result: string[] = [];
  for (const value of urls) {
    const text = value.trim();
    if (!text) continue;
    try {
      const url = new URL(text);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
    } catch { return null; }
    result.push(text);
  }
  return result;
}

export function prepareProviderExecutionUpdate(
  booking: BookingRecord,
  companyId: string,
  providerUserId: string,
  status: BookingExecutionStatus,
  note: string,
  evidenceUrls: readonly string[],
  at: string,
): BookingExecutionPatch | null {
  if (booking.companyId !== companyId || booking.status !== 'confirmed') return null;
  const current = booking.execution?.status ?? 'scheduled';
  const allowed: Record<string, BookingExecutionStatus[]> = {
    scheduled: ['setup', 'in_progress'],
    setup: ['in_progress'],
    in_progress: ['awaiting_customer'],
  };
  if (!allowed[current]?.includes(status)) return null;
  const evidence = safeEvidence(evidenceUrls);
  if (!evidence || (status === 'awaiting_customer' && evidence.length === 0)) return null;
  const entry: BookingExecutionEntry = { status, at, byUserId: providerUserId, note: note.trim(), evidenceUrls: evidence };
  const execution: BookingExecution = { status, updatedAt: at, history: [...(booking.execution?.history ?? []), entry] };
  return { execution };
}

export function prepareCustomerExecutionDecision(
  booking: BookingRecord,
  customerId: string,
  decision: 'confirm' | 'dispute',
  note: string,
  at: string,
): BookingExecutionPatch | null {
  const current = booking.execution;
  if (booking.customerId !== customerId || booking.status !== 'confirmed' || current?.status !== 'awaiting_customer') return null;
  const evidence = current.history.some((entry) => entry.status === 'awaiting_customer' && entry.evidenceUrls.length > 0);
  if (!evidence) return null;
  const status: BookingExecutionStatus = decision === 'confirm' ? 'completed' : 'disputed';
  const entry: BookingExecutionEntry = { status, at, byUserId: customerId, note: note.trim(), evidenceUrls: [] };
  const execution: BookingExecution = { status, updatedAt: at, history: [...current.history, entry] };
  if (decision === 'dispute') return { execution };
  const statusHistory = [...(booking.statusHistory ?? []), { status: 'completed', at, byUserId: customerId, note: 'Completion confirmed by customer.' }];
  return { execution, status: 'completed', statusHistory };
}
