import { AiError } from '../models/ai.models';

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** FNV-1a: cache key for embedded text. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

export interface KnowledgeChunk {
  source: string;
  text: string;
  /** Roles allowed to see this section ("<!-- audience: admin, company -->" inside it). Absent = everyone. */
  audience?: string[];
}

/**
 * One chunk per "## " section of a markdown document. The text is kept exactly as written, because the precomputed
 * vectors (scripts/build-embeddings.mjs) are keyed by its hash.
 */
export function chunkMarkdown(source: string, markdown: string): KnowledgeChunk[] {
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? source;
  return markdown
    .split(/^##\s+/m)
    .slice(1)
    .map((section) => {
      const audience = /<!--\s*audience:\s*([\w, -]+?)\s*-->/.exec(section)?.[1]?.split(',').map((r) => r.trim()).filter(Boolean);
      return { source: title, text: section.trim(), ...(audience?.length ? { audience } : {}) };
    })
    .filter((c) => c.text.length > 0);
}

/**
 * One job at a time on the shared 8 GB GPU: Ollama and ComfyUI work never runs side by side.
 * A job cancelled while waiting never starts.
 */
export class GpuQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  /** @param maxWaiting jobs allowed to wait behind the running one; more are refused at once. */
  constructor(private readonly maxWaiting = Infinity) {}

  /** Jobs running or waiting right now. */
  get pending(): number {
    return this.waiting;
  }

  run<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.waiting > this.maxWaiting) return Promise.reject(new AiError('unavailable', 'The AI engine is busy with other requests. Try again in a moment.'));
    this.waiting++;
    const next = this.tail.then(() => {
      if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.');
      return job();
    });
    this.tail = next.then(
      () => void this.waiting--,
      () => void this.waiting--,
    );
    return next;
  }
}
