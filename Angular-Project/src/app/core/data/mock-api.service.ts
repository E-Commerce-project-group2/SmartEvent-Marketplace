import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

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

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const status = err instanceof HttpErrorResponse ? err.status : -1;
  if (status === 0) return new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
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

  private url(resource: string, id?: string): string {
    const base = environment.mockApi.baseUrl;
    return id === undefined ? `${base}/${resource}` : `${base}/${resource}/${encodeURIComponent(id)}`;
  }

  async list<T>(resource: string, params?: Params): Promise<T[]> {
    try {
      const rows = await firstValueFrom(this.http.get<T[]>(this.url(resource), { params }));
      return Array.isArray(rows) ? rows : [];
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return [];
      throw toApiError(err);
    }
  }

  async get<T>(resource: string, id: string): Promise<T | null> {
    try {
      return await firstValueFrom(this.http.get<T>(this.url(resource, id)));
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return null;
      throw toApiError(err);
    }
  }

  async create<T>(resource: string, body: object): Promise<T> {
    try {
      return await firstValueFrom(this.http.post<T>(this.url(resource), body));
    } catch (err) {
      throw toApiError(err);
    }
  }

  async update<T>(resource: string, id: string, body: object): Promise<T> {
    try {
      return await firstValueFrom(this.http.put<T>(this.url(resource, id), body));
    } catch (err) {
      throw toApiError(err);
    }
  }

  async remove(resource: string, id: string): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(this.url(resource, id)));
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) return;
      throw toApiError(err);
    }
  }
}
