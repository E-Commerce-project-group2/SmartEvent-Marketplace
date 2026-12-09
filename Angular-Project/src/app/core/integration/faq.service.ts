import { listBody, listFromError } from '../data/api-read';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { isFaqRecord, nextFaqVersion, publishedFaq } from './faq-knowledge';
import type { FaqRecord, FaqStatus, FaqText } from './faq-knowledge';

/**
 * AD51 / Decision 18: the FAQ store. URL from `environment.faqUrl` (a MockAPI collection the team creates); while it is empty the
 * admin page says it is not set up and the public page keeps its built-in questions. The administrator check is client-side only:
 * MockAPI itself does not enforce it.
 */
@Injectable({ providedIn: 'root' })
export class FaqService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private cachedPublished: Promise<FaqRecord[]> | null = null;
  /** Increases on every saved change, so caches (public page, assistant knowledge) know to reload. */
  readonly revision = signal(0);

  private get url(): string {
    return (environment as { faqUrl?: string }).faqUrl ?? '';
  }

  get configured(): boolean {
    return /^https:\/\/[a-z0-9]+\.mockapi\.io\//.test(this.url);
  }

  /** R-05: an unfiltered read; a 404 means the configured `faq` collection is missing, a non-array body is invalid data. */
  private async rows(): Promise<unknown[]> {
    let body: unknown;
    try {
      body = await firstValueFrom(this.http.get<unknown[]>(this.url));
    } catch (e) {
      return listFromError(e instanceof HttpErrorResponse ? e.status : -1, false);
    }
    return listBody(body);
  }

  /** Public: published entries only. Cached until the next saved change. */
  published(): Promise<FaqRecord[]> {
    if (!this.configured) return Promise.resolve([]);
    return (this.cachedPublished ??= this.rows().then(publishedFaq).catch((e) => {
      this.cachedPublished = null;
      throw e;
    }));
  }

  /** Administrator: every entry with its history. */
  async all(): Promise<FaqRecord[]> {
    this.requireAdmin();
    return (await this.rows()).filter(isFaqRecord).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
  }

  async save(current: FaqRecord | null, text: FaqText, to: FaqStatus): Promise<FaqRecord> {
    const user = this.requireAdmin();
    // re-read so an edit made meanwhile by another administrator is not silently overwritten
    let base = current;
    if (current) {
      const fresh = await firstValueFrom(this.http.get<unknown>(`${this.url}/${encodeURIComponent(current.id)}`));
      if (!isFaqRecord(fresh)) throw new Error('This question no longer exists.');
      if (fresh.version !== current.version) throw new Error('Another administrator changed this question. Reload and try again.');
      base = fresh;
    }
    const { problem, record } = nextFaqVersion(base, text, to, new Date().toISOString(), user.id);
    if (problem || !record) throw new Error(problem);
    const saved = base
      ? await firstValueFrom(this.http.put<unknown>(`${this.url}/${encodeURIComponent(base.id)}`, record))
      : await firstValueFrom(this.http.post<unknown>(this.url, record));
    if (!isFaqRecord(saved)) throw new Error('The FAQ store returned an unexpected record.');
    this.cachedPublished = null;
    this.revision.update((n) => n + 1);
    return saved;
  }

  private requireAdmin() {
    if (!this.configured) throw new Error('The FAQ store is not set up yet: the FAQ resource URL is missing.');
    const user = this.auth.user();
    if (!user || !this.auth.hasRole(['admin'])) throw new Error('Only an administrator can manage the FAQ.');
    return user;
  }
}
