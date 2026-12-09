import { FaqService } from '../../integration/faq.service';
import { faqRecordsToEntries, faqToKnowledgeMarkdown } from '../../integration/faq-knowledge';
import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import { chunkMarkdown, cosine, hash } from '../utils/text';
import type { KnowledgeChunk } from '../utils/text';

export interface RagHit {
  source: string;
  text: string;
  score: number;
}

const MIN_SCORE = 0.42;

/**
 * BGE-M3 semantic search over public/ai/knowledge, and over any list of records the caller has already been allowed to read.
 * Knowledge vectors are precomputed and kept; every other vector (questions, record texts) sits in a bounded cache that is
 * emptied when the account changes. It returns only what exists: no match is an empty list, never an invented answer.
 */
@Injectable({ providedIn: 'root' })
export class AiRagService {
  private readonly gateway = inject(AiGatewayService);
  private readonly stored = new Map<string, number[]>(); // precomputed knowledge vectors
  private readonly cache = new Map<string, number[]>(); // everything else, oldest first
  private chunks: Promise<KnowledgeChunk[]> | null = null;
  /** Decision 18: published FAQ entries are part of the knowledge; a saved FAQ change (new revision) reloads them. */
  private readonly faq = inject(FaqService);
  private faqRevision = 0; // FaqService.revision starts at 0

  private async json<T>(url: string, fallback: T): Promise<T> {
    try {
      const response = await fetch(url);
      return response.ok ? ((await response.json()) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private load(): Promise<KnowledgeChunk[]> {
    if (this.faqRevision !== this.faq.revision()) this.chunks = null;
    this.faqRevision = this.faq.revision();
    return (this.chunks ??= (async () => {
      const files = await this.json<string[]>('ai/knowledge/index.json', []);
      const docs = await Promise.all(files.map(async (f) => chunkMarkdown(f, await (await fetch(`ai/knowledge/${f}`)).text())));
      // precomputed vectors (scripts/build-embeddings.mjs), keyed by the hash of the chunk text
      const vectors = (await this.json<{ vectors?: Record<string, number[]> }>('ai/embeddings/knowledge.json', {})).vectors ?? {};
      for (const [key, vector] of Object.entries(vectors)) if (Array.isArray(vector) && vector.length) this.stored.set(key, vector);
      // only published entries; an unreachable FAQ store leaves the file knowledge as it is
      const faq = faqToKnowledgeMarkdown(faqRecordsToEntries(await this.faq.published().catch(() => [])));
      return [...docs.flat(), ...(faq ? chunkMarkdown('faq (published)', faq) : [])];
    })().catch((e) => {
      this.chunks = null;
      throw e;
    }));
  }

  private known(key: string): number[] | undefined {
    return this.stored.get(key) ?? this.cache.get(key);
  }

  private async vectors(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const missing = [...new Set(texts.filter((t) => !this.known(hash(t))))];
    for (let i = 0; i < missing.length; i += 32) {
      const batch = missing.slice(i, i + 32);
      const result = await this.gateway.embed(batch, signal);
      batch.forEach((t, j) => {
        const vector = result[j];
        if (!vector?.length || vector.some((v) => !Number.isFinite(v))) throw new AiError('invalid-output', 'The embedding model returned an unusable vector.');
        this.cache.set(hash(t), vector);
      });
    }
    while (this.cache.size > Math.max(AI_CONFIG.limits.maxCachedVectors, texts.length)) this.cache.delete(this.cache.keys().next().value as string);
    return texts.map((t) => this.known(hash(t))!);
  }

  /** Empties the vectors of questions and records, keeps the public knowledge base. Called when the account changes. */
  forgetPrivate(): void {
    this.cache.clear();
  }

  async rank<T>(query: string, items: readonly T[], textOf: (item: T) => string, signal?: AbortSignal): Promise<{ item: T; score: number }[]> {
    if (!items.length) return [];
    const [q, ...rest] = await this.vectors([query, ...items.map(textOf)], signal);
    if (rest.some((v) => v.length !== q!.length)) throw new AiError('invalid-output', 'The embedding vectors do not match. Rebuild them with scripts/build-embeddings.mjs.');
    return items.map((item, i) => ({ item, score: cosine(q!, rest[i]!) })).sort((a, b) => b.score - a.score);
  }

  /**
   * Knowledge sections close to the question, limited to the sections the role may see; empty when nothing is close enough.
   * Without a role only sections open to everyone are searched.
   */
  async search(query: string, topK = 4, signal?: AbortSignal, role?: string): Promise<RagHit[]> {
    const visible = (await this.load()).filter((c) => !c.audience || (!!role && c.audience.includes(role)));
    const ranked = await this.rank(query, visible, (c) => c.text, signal);
    return ranked
      .filter((r) => r.score >= MIN_SCORE)
      .slice(0, topK)
      .map((r) => ({ source: r.item.source, text: r.item.text, score: r.score }));
  }
}
