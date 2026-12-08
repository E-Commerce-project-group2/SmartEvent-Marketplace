import { Injectable } from '@angular/core';

/** In-memory cache with TTL. Large datasets: fetch once, query many times. */
@Injectable({ providedIn: 'root' })
export class CacheService {
  private readonly store = new Map<string, { value: unknown; expires: number }>();

  async getOrLoad<T>(key: string, loader: () => Promise<T>, ttlMs = 5 * 60_000): Promise<T> {
    const hit = this.store.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as T;
    const value = await loader();
    this.store.set(key, { value, expires: Date.now() + ttlMs });
    return value;
  }

  clear(): void {
    this.store.clear();
  }
}
