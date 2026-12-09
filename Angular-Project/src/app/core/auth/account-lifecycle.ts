// The account lifecycle in one place. Pure functions, no API calls: UserService and CompanyService apply them.
//
// IMPORTANT: this decides what the app ALLOWS. MockAPI cannot enforce it (anyone who can call the API can write any
// status), so it is not real security. See docs/AUTHORIZATION.md.
import type { AccountStatus, UserRole } from './auth.models';
import type { CompanyStatus } from '../data/user-company.models';

/** The four agreed states. A company uses "approved" where an account uses "active"; the other three are the same. */
export type LifecycleState = AccountStatus;

/**
 * 'needs_correction' (DFD AD07) is PREPARED but OFF: the team has not approved it. While this is false it is not a
 * valid state, no transition leads to it, and CompanyService.requestCorrection() refuses.
 * To turn it on: team approval, add it to AccountStatus and ACCOUNT_STATUSES, set this to true, update the tests.
 */
export const NEEDS_CORRECTION_ENABLED: boolean = false;
export const PLANNED_NEEDS_CORRECTION = 'needs_correction' as const;

/** Allowed moves. Anything not listed is refused. Rejection is only possible from pending. */
export const ALLOWED_TRANSITIONS: Readonly<Record<LifecycleState, readonly LifecycleState[]>> = {
  pending: ['active', 'rejected'],
  active: ['suspended'],
  suspended: ['active'],
  // Reopen the review, or overturn the rejection (the second one needs a written reason).
  rejected: ['pending', 'active'],
};

/** Moves that start a negative decision or reverse one: they must carry a written reason. */
const NEEDS_REASON = (from: LifecycleState, to: LifecycleState): boolean =>
  to === 'rejected' || to === 'suspended' || (from === 'rejected' && to === 'active');

export const MAX_REASON_LENGTH = 500;

export const companyStatusToState = (s: CompanyStatus): LifecycleState => (s === 'approved' ? 'active' : s);
export const stateToCompanyStatus = (s: LifecycleState): CompanyStatus => (s === 'active' ? 'approved' : s);

export function isTransitionAllowed(from: LifecycleState, to: LifecycleState): boolean {
  if ((to as string) === PLANNED_NEEDS_CORRECTION || (from as string) === PLANNED_NEEDS_CORRECTION) return NEEDS_CORRECTION_ENABLED;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export class LifecycleError extends Error {
  constructor(
    /** HTTP-like code: 400 bad request, 409 not a valid move. */
    readonly status: 400 | 409,
    message: string,
  ) {
    super(message);
  }
}

/**
 * What an administrator decides. It is the contract for the admin screens and for any future audit log.
 * `actorUserId` comes from the signed-in session, never from the request. `recordVersion` is the `updatedAt` the
 * admin was looking at: if the record changed since, the decision is refused (stale screen).
 *
 * NOT an audit trail: MockAPI offers no append-only or tamper-proof storage, so nothing here is guaranteed to be kept.
 */
export interface AdminStatusDecision {
  subject: 'user' | 'company';
  subjectId: string;
  actorUserId: string;
  reason: string;
  decidedAt: string;
  recordVersion: string;
  previousStatus: LifecycleState;
  newStatus: LifecycleState;
}

export interface DecisionInput {
  subject: 'user' | 'company';
  subjectId: string;
  actorUserId: string;
  previousStatus: LifecycleState;
  newStatus: LifecycleState;
  reason: string;
  /** updatedAt of the record as the admin saw it. */
  recordVersion: string;
  /** If the admin screen sent the version it displayed, it must still match. */
  expectedVersion?: string;
  now?: Date;
}

/** Validates the move and builds the decision. Throws LifecycleError; never returns an invalid decision. */
export function buildAdminDecision(input: DecisionInput): AdminStatusDecision {
  const reason = input.reason.trim();
  if (input.previousStatus === input.newStatus) throw new LifecycleError(409, `The ${input.subject} is already ${input.newStatus}.`);
  if (!isTransitionAllowed(input.previousStatus, input.newStatus)) {
    throw new LifecycleError(409, `A ${input.subject} cannot go from ${input.previousStatus} to ${input.newStatus}.`);
  }
  if (NEEDS_REASON(input.previousStatus, input.newStatus) && !reason) {
    throw new LifecycleError(400, `A reason is required to move a ${input.subject} from ${input.previousStatus} to ${input.newStatus}.`);
  }
  if (reason.length > MAX_REASON_LENGTH) throw new LifecycleError(400, `The reason is longer than ${MAX_REASON_LENGTH} characters.`);
  if (input.expectedVersion !== undefined && input.expectedVersion !== input.recordVersion) {
    throw new LifecycleError(409, `This ${input.subject} was changed by someone else. Reload and try again.`);
  }
  return {
    subject: input.subject,
    subjectId: input.subjectId,
    actorUserId: input.actorUserId,
    reason,
    decidedAt: (input.now ?? new Date()).toISOString(),
    recordVersion: input.recordVersion,
    previousStatus: input.previousStatus,
    newStatus: input.newStatus,
  };
}

/**
 * The status that counts for permissions: the most restrictive of the user and, for a seller, their company.
 * A person can be active while their business is pending, rejected or suspended; the business then has no access.
 */
export function effectiveAccountStatus(role: UserRole, userStatus: AccountStatus, companyStatus: CompanyStatus | null): AccountStatus {
  if (userStatus !== 'active') return userStatus;
  if (role !== 'company' && role !== 'service_provider') return userStatus;
  if (companyStatus === null) return 'pending'; // a seller without a company has no access
  return companyStatusToState(companyStatus);
}

/** Describes a user/company pair that disagrees (for a report or a screen), or null when they are consistent. */
export function statusInconsistency(role: UserRole, userStatus: AccountStatus, companyStatus: CompanyStatus | null): string | null {
  if (role !== 'company' && role !== 'service_provider') return null;
  if (companyStatus === null) return 'This seller has no company record.';
  const company = companyStatusToState(companyStatus);
  if (userStatus === 'active' && company === 'pending') return 'The account is active but its company is still pending.';
  if (userStatus === 'pending' && company === 'active') return 'The company is approved but the account is still pending.';
  if (userStatus === 'rejected' && company !== 'rejected') return 'The account is rejected but its company is not.';
  if (company === 'rejected' && userStatus !== 'rejected') return 'The company is rejected but the account is not.';
  return null;
}
