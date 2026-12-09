/**
 * R-05: how a read of a MockAPI list is interpreted. One rule for every list read, so an important failure is never shown as
 * "nothing here":
 *
 *   200 + array                    -> the rows (an empty array is a real empty list)
 *   200 + anything else            -> 'invalid-data'      (wrong endpoint or a changed schema, never [])
 *   404 on a FILTERED list         -> []                  (MockAPI answers 404 when a filter matches nothing)
 *   404 on an UNFILTERED list      -> 'missing-resource'  (the collection does not exist or the URL is wrong)
 *   0 / timeout                    -> 'network' / 'timeout'
 *   401 / 403                      -> 'unauthorized' / 'forbidden'
 *   429                            -> 'rate-limited'
 *   anything else                  -> 'server'
 * "Not configured" (no URL set for an optional external collection) is decided by the caller BEFORE any request; it is not an error.
 */
export type ListFailure = 'invalid-data' | 'missing-resource' | 'network' | 'timeout' | 'unauthorized' | 'forbidden' | 'rate-limited' | 'server';

export const LIST_FAILURE_MESSAGES: Record<ListFailure, string> = {
  'invalid-data': 'The server answered with data the app cannot read.',
  'missing-resource': 'This data source was not found. The API address may be wrong or the collection does not exist yet.',
  network: 'Cannot reach the server. Check your connection and try again.',
  timeout: 'The server took too long to answer. Please try again.',
  unauthorized: 'Please sign in again to continue.',
  forbidden: 'You do not have permission to do this.',
  'rate-limited': 'Too many requests. Please wait a moment and try again.',
  server: 'The server could not complete the request. Please try again.',
};

export class ListReadError extends Error {
  constructor(readonly kind: ListFailure, readonly status: number) {
    super(LIST_FAILURE_MESSAGES[kind]);
  }
}

/** True when the request carried at least one filter parameter (only then may a 404 mean "no match"). */
export function isFiltered(params: Record<string, unknown> | null | undefined): boolean {
  return !!params && Object.values(params).some((v) => v !== undefined && v !== null && v !== '');
}

/** The failure kind for an HTTP status (0 = network, 408 or -1 with timeout = timeout), or null when 404 means an empty filtered list. */
export function listFailure(status: number, filtered: boolean, timedOut = false): ListFailure | null {
  if (timedOut || status === 408) return 'timeout';
  if (status === 404) return filtered ? null : 'missing-resource';
  if (status === 0) return 'network';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate-limited';
  return 'server';
}

/** A 200 body: the rows, or an 'invalid-data' error. */
export function listBody<T>(body: unknown): T[] {
  if (!Array.isArray(body)) throw new ListReadError('invalid-data', 200);
  return body as T[];
}

/** Result of a failed request: [] for a filtered 404, otherwise a ListReadError of the right kind. */
export function listFromError<T>(status: number, filtered: boolean, timedOut = false): T[] {
  const kind = listFailure(status, filtered, timedOut);
  if (kind === null) return [];
  throw new ListReadError(kind, status);
}
