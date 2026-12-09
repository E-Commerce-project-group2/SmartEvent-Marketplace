/**
 * REV-10 / O44: supplier quality score. Weights and rules approved by Tariq on 2026-12-09 (no team or instructor approval is
 * recorded here). Pure and deterministic: the same evidence always gives the same score and the same explanation.
 *
 *   Published reviews ......................... 40 %   (average of published verified reviews, 1–5 mapped to 0–100)
 *   Successful transactions ................... 25 %   (completed ÷ all finished transactions)
 *   On-time completion ........................ 20 %   (completed on or before the promised date ÷ completions with a promised date)
 *   Low supplier-attributable cancellations ... 10 %   (100 − supplier cancellations/rejections ÷ finished transactions)
 *   Dispute-free performance ..................  5 %   (100 − disputes resolved in the customer's favour ÷ finished transactions)
 *
 * A score exists only with at least five completed transactions AND verified evidence for every one of the five metrics. Otherwise
 * the answer is "Insufficient data": a missing metric is never invented and its weight is never moved to the others.
 * Grades: 90–100 Excellent, 75–<90 Good, 60–<75 Fair, <60 Needs improvement.
 */
export type QualityComponentKey = 'reviews' | 'success' | 'onTime' | 'cancellations' | 'disputes';

export const QUALITY_WEIGHTS: Readonly<Record<QualityComponentKey, number>> = { reviews: 40, success: 25, onTime: 20, cancellations: 10, disputes: 5 };
export const MIN_COMPLETED_TRANSACTIONS = 5;
/** Verified evidence needed for the review and on-time metrics: at least one item (no higher threshold was decided). */
export const MIN_VERIFIED_REVIEWS = 1;
export const MIN_MEASURED_COMPLETIONS = 1;

export interface SupplierEvidence {
  /** Average (1 to 5) and count of PUBLISHED, VERIFIED reviews of the supplier's products, services and company page. */
  verifiedReviewAverage: number | null;
  verifiedReviewCount: number;
  /** Final states of the supplier's own orders, rentals and bookings. */
  completedTransactions: number;
  supplierCancelledTransactions: number;
  /** Cancellations by the customer: they count as finished but not against the supplier. */
  customerCancelledTransactions: number;
  /** Completions with a promised date, and how many of them were on time. */
  completionsMeasured: number;
  completionsOnTime: number;
  /** Finalized disputes about the supplier: null when the disputes store is not available (then the metric is missing). */
  disputesResolvedAgainst: number | null;
}

export type QualityGrade = 'excellent' | 'good' | 'fair' | 'needs_improvement';

export interface QualityComponent {
  key: QualityComponentKey;
  /** 0 to 100 */
  value: number;
  weight: number;
  detail: string;
}

export type SupplierQuality =
  | { status: 'insufficient-data'; score: null; grade: null; components: QualityComponent[]; missing: string[] }
  | { status: 'scored'; score: number; grade: QualityGrade; components: QualityComponent[]; missing: [] };

const round1 = (n: number): number => Math.round(n * 10) / 10;
const count = (n: unknown): number => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : 0);

export function gradeOf(score: number): QualityGrade {
  if (score >= 90) return 'excellent';
  if (score >= 75) return 'good';
  if (score >= 60) return 'fair';
  return 'needs_improvement';
}

export function computeSupplierQuality(evidence: SupplierEvidence): SupplierQuality {
  const components: QualityComponent[] = [];
  const missing: string[] = [];
  const completed = count(evidence.completedTransactions);
  const supplierCancelled = count(evidence.supplierCancelledTransactions);
  const finished = completed + supplierCancelled + count(evidence.customerCancelledTransactions);

  if (completed < MIN_COMPLETED_TRANSACTIONS) missing.push(`completed transactions: ${completed} of ${MIN_COMPLETED_TRANSACTIONS}`);

  const avg = evidence.verifiedReviewAverage;
  const reviews = count(evidence.verifiedReviewCount);
  if (typeof avg === 'number' && Number.isFinite(avg) && avg >= 1 && avg <= 5 && reviews >= MIN_VERIFIED_REVIEWS) {
    components.push({ key: 'reviews', value: round1(((avg - 1) / 4) * 100), weight: QUALITY_WEIGHTS.reviews, detail: `${reviews} published verified reviews, average ${round1(avg)} of 5` });
  } else missing.push('published reviews: no published verified review yet');

  if (finished > 0) {
    components.push({ key: 'success', value: round1((completed / finished) * 100), weight: QUALITY_WEIGHTS.success, detail: `${completed} of ${finished} finished transactions completed` });
    components.push({ key: 'cancellations', value: round1(100 - (supplierCancelled / finished) * 100), weight: QUALITY_WEIGHTS.cancellations, detail: `${supplierCancelled} of ${finished} cancelled or rejected by the supplier` });
  } else missing.push('transactions: none finished yet');

  const measured = count(evidence.completionsMeasured);
  const onTime = count(evidence.completionsOnTime);
  if (measured >= MIN_MEASURED_COMPLETIONS && onTime <= measured) {
    components.push({ key: 'onTime', value: round1((onTime / measured) * 100), weight: QUALITY_WEIGHTS.onTime, detail: `${onTime} of ${measured} completions on or before the promised date` });
  } else missing.push('on-time completion: no completion with a promised date');

  if (evidence.disputesResolvedAgainst === null || evidence.disputesResolvedAgainst === undefined) {
    missing.push('disputes: the disputes store is not available, so dispute outcomes cannot be verified');
  } else if (finished > 0) {
    const against = count(evidence.disputesResolvedAgainst);
    components.push({ key: 'disputes', value: round1(Math.max(0, 100 - (against / finished) * 100)), weight: QUALITY_WEIGHTS.disputes, detail: `${against} disputes resolved in the customer's favour in ${finished} finished transactions` });
  }

  if (missing.length || components.length !== 5) return { status: 'insufficient-data', score: null, grade: null, components, missing };
  const score = round1(components.reduce((sum, c) => sum + c.value * c.weight, 0) / 100);
  return { status: 'scored', score, grade: gradeOf(score), components, missing: [] };
}

const GRADE_TEXT: Record<QualityGrade, string> = { excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_improvement: 'Needs improvement' };

/** Text for a screen. */
export function describeSupplierQuality(q: SupplierQuality): string {
  return q.status === 'scored' ? `${q.score} / 100 · ${GRADE_TEXT[q.grade]}` : 'Insufficient data';
}

const ORDER_DONE = ['delivered', 'completed'];
const RENTAL_DONE = ['returned', 'completed'];
const BOOKING_DONE = ['completed'];

/**
 * Final states of the supplier's own records. Supplier-attributable: a rental or booking the supplier rejected, and an order the
 * supplier cancelled (its history says "Cancelled by company"). A customer's own cancellation is not the supplier's fault.
 */
export function countFinishedTransactions(input: {
  orders: readonly { status: string; statusHistory?: readonly { status: string; note?: string; byUserId?: string }[]; customerId?: string }[];
  rentals: readonly { status: string; customerId?: string; statusHistory?: readonly { status: string; byUserId?: string }[] }[];
  bookings: readonly { status: string; customerId?: string; statusHistory?: readonly { status: string; byUserId?: string }[] }[];
}): { completed: number; supplierCancelled: number; customerCancelled: number } {
  const byCustomer = (r: { customerId?: string; statusHistory?: readonly { status: string; byUserId?: string }[] }) =>
    (r.statusHistory ?? []).some((h) => h.status === 'cancelled' && !!h.byUserId && h.byUserId === r.customerId);
  const completed = input.orders.filter((o) => ORDER_DONE.includes(o.status)).length
    + input.rentals.filter((r) => RENTAL_DONE.includes(r.status)).length
    + input.bookings.filter((b) => BOOKING_DONE.includes(b.status)).length;
  let supplierCancelled = input.rentals.filter((r) => r.status === 'rejected').length + input.bookings.filter((b) => b.status === 'rejected').length;
  let customerCancelled = 0;
  for (const r of [...input.orders, ...input.rentals, ...input.bookings]) {
    if (r.status !== 'cancelled') continue;
    if (byCustomer(r)) customerCancelled++;
    else supplierCancelled++;
  }
  return { completed, supplierCancelled, customerCancelled };
}

const endOfDay = (date: string) => Date.parse(`${date.slice(0, 10)}T23:59:59+03:00`);

/**
 * On-time completion. Measured only when both the promise and the actual time are recorded:
 *   orders: delivered/completed with `delivery.expectedDate` and `delivery.deliveredAt` (on time = delivered by the end of that day);
 *   rentals: handed over ('delivered' in the history) by the end of the rental start day;
 *   shipments of a Delivery provider: delivered at or before `estimatedDeliveryAt`.
 * Bookings carry no completion deadline, so they are not measured.
 */
export function measureCompletions(input: {
  orders: readonly { status: string; delivery?: { expectedDate?: string | null; deliveredAt?: string | null } | null }[];
  rentals: readonly { status: string; period?: { startDate: string }; statusHistory?: readonly { status: string; at: string }[] }[];
  shipments: readonly { status: string; estimatedDeliveryAt?: string | null; deliveredAt?: string | null }[];
}): { measured: number; onTime: number } {
  let measured = 0;
  let onTime = 0;
  const add = (promised: number, actual: number) => {
    if (!Number.isFinite(promised) || !Number.isFinite(actual)) return;
    measured++;
    if (actual <= promised) onTime++;
  };
  for (const o of input.orders) {
    if (!ORDER_DONE.includes(o.status) || !o.delivery?.expectedDate || !o.delivery.deliveredAt) continue;
    add(endOfDay(o.delivery.expectedDate), Date.parse(o.delivery.deliveredAt));
  }
  for (const r of input.rentals) {
    const handed = (r.statusHistory ?? []).find((h) => h.status === 'delivered');
    if (!handed || !r.period?.startDate) continue;
    add(endOfDay(r.period.startDate), Date.parse(handed.at));
  }
  for (const s of input.shipments) {
    if (s.status !== 'delivered' || !s.estimatedDeliveryAt || !s.deliveredAt) continue;
    add(Date.parse(s.estimatedDeliveryAt), Date.parse(s.deliveredAt));
  }
  return { measured, onTime };
}

/** Kept for the delivery report callers: on-time shipments only. */
export function measureDeliveries(shipments: readonly { status: string; estimatedDeliveryAt?: string | null; deliveredAt?: string | null }[]): { measured: number; onTime: number } {
  return measureCompletions({ orders: [], rentals: [], shipments });
}

/** Disputes about the supplier that were finalized in the customer's favour ('resolved'); 'rejected' disputes do not count. */
export function disputesAgainst(disputes: readonly { companyId: string; status: string }[], companyId: string): number {
  return disputes.filter((d) => String(d.companyId) === String(companyId) && d.status === 'resolved').length;
}
