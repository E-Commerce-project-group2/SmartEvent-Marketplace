import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, TimeoutError, firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LIST_FAILURE_MESSAGES, isFiltered } from './api-read';

/** Error with an HTTP status (0 = network problem) and a message that is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Params = Record<string, string | number | boolean>;

/** A request that takes longer than this fails with status 408 instead of hanging the page. */
export const REQUEST_TIMEOUT_MS = 15000;

/** Optional extras for a read: an AbortSignal cancels a request that is no longer needed (e.g. a newer search). */
export interface RequestOptions {
  signal?: AbortSignal;
}

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof TimeoutError) return new ApiError(408, 'The server took too long to answer. Please try again.');
  const status = err instanceof HttpErrorResponse ? err.status : -1;
  if (status === 0) return new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  if (status === 401) return new ApiError(401, 'Please sign in again to continue.');
  if (status === 403) return new ApiError(403, 'You do not have permission to do this.');
  if (status === 429) return new ApiError(429, 'Too many requests. Please wait a moment and try again.');
  return new ApiError(status, 'The server could not complete the request. Please try again.');
}

/**
 * The only wrapper around the MockAPI project (users, companies, ...).
 * MockAPI quirks handled here: a filter with no match answers 404, so `list` returns [] and `get` returns null.
 * Filters are substring matches, so callers that need an exact match must compare the result (see UserService).
 */
@Injectable({ providedIn: 'root' })
export class MockApiService {
  private readonly http = inject(HttpClient);

  /** Applies the timeout and the optional cancellation to every request. */
  private run<R>(request: Observable<R>, options?: RequestOptions): Promise<R> {
    const signal = options?.signal;
    const timed = firstValueFrom(request.pipe(timeout(REQUEST_TIMEOUT_MS)));
    if (!signal) return timed;
    if (signal.aborted) return Promise.reject(new ApiError(-2, 'The request was cancelled.'));
    return Promise.race([
      timed,
      new Promise<R>((_, reject) => signal.addEventListener('abort', () => reject(new ApiError(-2, 'The request was cancelled.')), { once: true })),
    ]);
  }

  private url(resource: string, id?: string): string {
    const base = environment.mockApi.baseUrl;
    return id === undefined ? `${base}/${resource}` : `${base}/${resource}/${encodeURIComponent(id)}`;
  }

  /**
   * R-05: a 404 is an empty list only for a FILTERED read (MockAPI answers 404 when a filter matches nothing). An unfiltered 404 means
   * the collection is missing or the address is wrong, and a body that is not an array is invalid data: both are errors, never [].
   */
  async list<T>(resource: string, params?: Params, options?: RequestOptions): Promise<T[]> {
    let rows: unknown;
    try {
      rows = await this.run(this.http.get<T[]>(this.url(resource), { params }), options);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        if (isFiltered(params)) return [];
        throw new ApiError(404, LIST_FAILURE_MESSAGES['missing-resource']);
      }
      throw toApiError(err);
    }
    if (!Array.isArray(rows)) throw new ApiError(200, LIST_FAILURE_MESSAGES['invalid-data']);
    return rows as T[];
  }

  async get<T>(resource: string, id: string, options?: RequestOptions): Promise<T | null> {
    try {
      return await this.run(this.http.get<T>(this.url(resource, id)), options);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return null;
      throw toApiError(err);
    }
  }

  async create<T>(resource: string, body: object): Promise<T> {
    try {
      return await this.run(this.http.post<T>(this.url(resource), body));
    } catch (err) {
      throw toApiError(err);
    }
  }

  async update<T>(resource: string, id: string, body: object): Promise<T> {
    try {
      return await this.run(this.http.put<T>(this.url(resource, id), body));
    } catch (err) {
      throw toApiError(err);
    }
  }

  async remove(resource: string, id: string): Promise<void> {
    try {
      await this.run(this.http.delete(this.url(resource, id)));
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return;
      throw toApiError(err);
    }
  }
}
