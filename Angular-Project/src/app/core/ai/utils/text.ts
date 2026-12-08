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

/** One chunk per "## " section of a markdown document. */
export function chunkMarkdown(source: string, markdown: string): { source: string; text: string }[] {
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? source;
  return markdown
    .split(/^##\s+/m)
    .slice(1)
    .map((section) => ({ source: title, text: section.trim() }))
    .filter((c) => c.text.length > 0);
}

/**
 * One job at a time on the shared 8 GB GPU: Ollama and ComfyUI work never runs side by side.
 * A job cancelled while waiting never starts.
 */
export class GpuQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const next = this.tail.then(() => {
      if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.');
      return job();
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
}
