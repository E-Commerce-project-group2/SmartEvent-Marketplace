/**
 * AD10 (account access review). Each account keeps its last sign-ins on its own `users` record (field `accessLog`, owned by
 * the auth owner), written by AuthService after Firebase has verified the identity:
 *   - outcome 'success': a session was opened (password, provider/passkey, or unlocking a locked session);
 *   - outcome 'refused': Firebase accepted the identity but the platform refused the session (suspended or rejected account).
 * Wrong passwords are NOT logged: before Firebase accepts the identity the app does not know which account it is, and
 * attaching attempts to an account by typed email would let anyone write into someone else's record.
 * Only the time, method, outcome and a reason code are stored: no IP address, device fingerprint or biometric data.
 * MockAPI cannot protect this field (any client can write it), so the log is an aid for the administrator, not evidence.
 */
export type AccessMethod = 'password' | 'provider' | 'unlock';
export type AccessOutcome = 'success' | 'refused';

export interface AccessEntry {
  at: string;
  method: AccessMethod;
  outcome: AccessOutcome;
  /** For 'refused': the AuthFailure code, for example 'auth/suspended'. Empty otherwise. */
  reason: string;
}

/** Entries kept per account; older ones are dropped. */
export const MAX_ACCESS_ENTRIES = 20;

const METHODS: AccessMethod[] = ['password', 'provider', 'unlock'];
const OUTCOMES: AccessOutcome[] = ['success', 'refused'];

/** Reads whatever the API returns into valid entries, oldest first. */
export function readAccessLog(raw: unknown): AccessEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is AccessEntry => !!e && typeof e === 'object' && typeof e.at === 'string' && Number.isFinite(Date.parse(e.at))
      && METHODS.includes(e.method) && OUTCOMES.includes(e.outcome))
    .map((e) => ({ at: e.at, method: e.method, outcome: e.outcome, reason: typeof e.reason === 'string' ? e.reason.slice(0, 60) : '' }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The log with one more entry, capped at MAX_ACCESS_ENTRIES. */
export function appendAccess(raw: unknown, entry: AccessEntry): AccessEntry[] {
  return [...readAccessLog(raw), entry].slice(-MAX_ACCESS_ENTRIES);
}

export interface AccessUser {
  id: string;
  name?: string;
  email?: string;
  role?: string;
  status?: string;
  lastLoginAt?: string | null;
  accessLog?: unknown;
}

export interface AccessRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  lastSuccess: string;
  successCount: number;
  refusedCount: number;
  lastRefused: string;
  entries: AccessEntry[];
}

/**
 * One row per account for the admin page, accounts with refused sign-ins first, then the most recent activity.
 * lastLoginAt (written before this log existed) is used when the log has no successful entry yet.
 */
export function accessReview(users: readonly AccessUser[]): AccessRow[] {
  return users.map((u) => {
    const entries = readAccessLog(u.accessLog);
    const ok = entries.filter((e) => e.outcome === 'success');
    const refused = entries.filter((e) => e.outcome === 'refused');
    return {
      id: String(u.id), name: u.name ?? '', email: u.email ?? '', role: u.role ?? '', status: u.status ?? '',
      lastSuccess: ok.at(-1)?.at ?? (typeof u.lastLoginAt === 'string' ? u.lastLoginAt : ''),
      successCount: ok.length, refusedCount: refused.length, lastRefused: refused.at(-1)?.at ?? '',
      entries: [...entries].reverse(),
    };
  }).sort((a, b) => (b.refusedCount > 0 ? 1 : 0) - (a.refusedCount > 0 ? 1 : 0)
    || (b.lastRefused || b.lastSuccess).localeCompare(a.lastRefused || a.lastSuccess));
}
