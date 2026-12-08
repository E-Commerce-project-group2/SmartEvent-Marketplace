import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { chunkMarkdown, cosine, hash } from '../utils/text';

export interface RagHit {
  source: string;
  text: string;
  score: number;
}

const MIN_SCORE = 0.42;

/** BGE-M3 semantic search over public/ai/knowledge, and over any list of records. Vectors are cached. */
@Injectable({ providedIn: 'root' })
export class AiRagService {
  private readonly gateway = inject(AiGatewayService);
  private readonly cache = new Map<string, number[]>();
  private chunks: Promise<{ source: string; text: string }[]> | null = null;

  private async json<T>(url: string, fallback: T): Promise<T> {
    try {
      const response = await fetch(url);
      return response.ok ? ((await response.json()) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private load(): Promise<{ source: string; text: string }[]> {
    return (this.chunks ??= (async () => {
      const files = await this.json<string[]>('ai/knowledge/index.json', []);
      const docs = await Promise.all(files.map(async (f) => chunkMarkdown(f, await (await fetch(`ai/knowledge/${f}`)).text())));
      // precomputed vectors (scripts/build-embeddings.mjs), keyed by the hash of the chunk text
      const stored = await this.json<{ vectors?: Record<string, number[]> }>('ai/embeddings/knowledge.json', {});
      for (const [key, vector] of Object.entries(stored.vectors ?? {})) this.cache.set(key, vector);
      return docs.flat();
    })().catch((e) => {
      this.chunks = null;
      throw e;
    }));
  }

  private async vectors(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const missing = [...new Set(texts.filter((t) => !this.cache.has(hash(t))))];
    for (let i = 0; i < missing.length; i += 32) {
      const batch = missing.slice(i, i + 32);
      const result = await this.gateway.embed(batch, signal);
      batch.forEach((t, j) => this.cache.set(hash(t), result[j]!));
    }
    return texts.map((t) => this.cache.get(hash(t))!);
  }

  async rank<T>(query: string, items: readonly T[], textOf: (item: T) => string, signal?: AbortSignal): Promise<{ item: T; score: number }[]> {
    if (!items.length) return [];
    const [q, ...rest] = await this.vectors([query, ...items.map(textOf)], signal);
    return items.map((item, i) => ({ item, score: cosine(q!, rest[i]!) })).sort((a, b) => b.score - a.score);
  }

  /** Knowledge sections close to the question; empty when nothing is close enough. */
  async search(query: string, topK = 4, signal?: AbortSignal): Promise<RagHit[]> {
    const ranked = await this.rank(query, await this.load(), (c) => c.text, signal);
    return ranked
      .filter((r) => r.score >= MIN_SCORE)
      .slice(0, topK)
      .map((r) => ({ source: r.item.source, text: r.item.text, score: r.score }));
  }
}
