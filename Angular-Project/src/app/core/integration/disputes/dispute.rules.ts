/**
 * Disputes: a customer raises a problem about one of their own orders, rentals or bookings; an administrator reviews and decides.
 * Pure rules (tested without a browser). Money is never moved here: a resolution only records the decision. Refunds stay in the
 * existing mock payment flow and are never triggered by this module.
 */
export type DisputeSource = 'order' | 'rental' | 'booking';
export type DisputeReason = 'not_delivered' | 'damaged' | 'not_as_described' | 'late' | 'billing' | 'other';
export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'rejected';

export const DISPUTE_REASONS: readonly { value: DisputeReason; label: string }[] = [
  { value: 'not_delivered', label: 'Not delivered' },
  { value: 'damaged', label: 'Damaged item' },
  { value: 'not_as_described', label: 'Not as described' },
  { value: 'late', label: 'Late delivery or service' },
  { value: 'billing', label: 'Billing problem' },
  { value: 'other', label: 'Other' },
];

export interface DisputeHistoryEntry {
  status: DisputeStatus;
  at: string;
  byRole: 'customer' | 'admin';
  note: string;
}

export interface DisputeRecord {
  id: string;
  customerId: string;
  companyId: string;
  sourceType: DisputeSource;
  sourceId: string;
  /** Order, rental or booking number shown to people (not an id). */
  sourceLabel: string;
  reason: DisputeReason;
  description: string;
  status: DisputeStatus;
  /** Set by the administrator when the dispute is resolved or rejected. */
  resolution: string;
  history: DisputeHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface NewDispute {
  sourceType: DisputeSource;
  sourceId: string;
  reason: DisputeReason;
  description: string;
}

/** The transaction the customer points at, as read from its owner service. */
export interface DisputeSourceFacts {
  customerId: string;
  companyId: string;
  label: string;
  status: string;
}

const REASONS = new Set(DISPUTE_REASONS.map((r) => r.value));
const SOURCES = new Set<DisputeSource>(['order', 'rental', 'booking']);
export const MIN_DESCRIPTION = 20;
export const MAX_DESCRIPTION = 1500;
export const MAX_RESOLUTION = 1000;

export function newDisputeProblem(input: NewDispute, customerId: string, source: DisputeSourceFacts | null, existing: readonly DisputeRecord[]): string {
  if (!SOURCES.has(input.sourceType)) return 'Choose an order, rental or booking.';
  if (!input.sourceId?.trim()) return 'Choose the transaction the problem is about.';
  if (!REASONS.has(input.reason)) return 'Choose a reason.';
  const text = input.description?.trim() ?? '';
  if (text.length < MIN_DESCRIPTION || text.length > MAX_DESCRIPTION) return `Describe the problem in ${MIN_DESCRIPTION} to ${MAX_DESCRIPTION} characters.`;
  if (!source || source.customerId !== customerId) return 'This transaction was not found in your account.';
  if (['cancelled', 'rejected'].includes(source.status)) return 'A cancelled or rejected transaction cannot be disputed.';
  const active = existing.some((d) => d.sourceType === input.sourceType && d.sourceId === input.sourceId && (d.status === 'open' || d.status === 'under_review'));
  if (active) return 'There is already an open dispute for this transaction.';
  return '';
}

/** Allowed administrator moves. A closed dispute (resolved or rejected) is final. */
const MOVES: Record<DisputeStatus, DisputeStatus[]> = {
  open: ['under_review', 'resolved', 'rejected'],
  under_review: ['resolved', 'rejected'],
  resolved: [],
  rejected: [],
};

export function canMove(from: DisputeStatus, to: DisputeStatus): boolean {
  return MOVES[from].includes(to);
}

export function decisionProblem(d: DisputeRecord, to: DisputeStatus, note: string): string {
  if (!canMove(d.status, to)) return `A dispute that is ${d.status.replace('_', ' ')} cannot become ${to.replace('_', ' ')}.`;
  const text = note.trim();
  if ((to === 'resolved' || to === 'rejected') && (text.length < 5 || text.length > MAX_RESOLUTION)) return `Explain the decision (5 to ${MAX_RESOLUTION} characters); the customer will see it.`;
  return '';
}

export function applyDecision(d: DisputeRecord, to: DisputeStatus, note: string, at: string): Pick<DisputeRecord, 'status' | 'resolution' | 'history' | 'updatedAt'> {
  const text = note.trim();
  return {
    status: to,
    resolution: to === 'resolved' || to === 'rejected' ? text : d.resolution,
    history: [...d.history, { status: to, at, byRole: 'admin', note: text }],
    updatedAt: at,
  };
}

/** Records that do not match the contract are dropped, never shown half-valid. */
export function isDisputeRecord(v: unknown): v is DisputeRecord {
  const d = v as DisputeRecord;
  return !!d && typeof d.id === 'string' && typeof d.customerId === 'string' && typeof d.companyId === 'string' && SOURCES.has(d.sourceType)
    && typeof d.sourceId === 'string' && REASONS.has(d.reason) && typeof d.description === 'string'
    && ['open', 'under_review', 'resolved', 'rejected'].includes(d.status) && Array.isArray(d.history);
}
