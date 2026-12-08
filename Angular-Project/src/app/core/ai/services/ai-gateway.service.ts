import { Injectable } from '@angular/core';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import type { AiModelKey, ChatMessage, Health, Schema } from '../models/ai.models';
import { GpuQueue } from '../utils/text';

export interface ComfyFile {
  filename: string;
  subfolder: string;
  type: string;
}

export interface ChatOptions {
  model: 'agent' | 'vision';
  messages: ChatMessage[];
  format?: Schema;
  tools?: { type: 'function'; function: { name: string; description: string; parameters: Schema } }[];
  signal?: AbortSignal;
}

/** The ONLY place that talks to Ollama and ComfyUI. */
@Injectable({ providedIn: 'root' })
export class AiGatewayService {
  readonly gpu = new GpuQueue();
  private installed: string[] | null = null;

  private async request(url: string, init: RequestInit, timeoutMs: number, signal: AbortSignal | undefined, server: string): Promise<Response> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const down = () => new AiError('unavailable', `${server} is not reachable. Start it and try again.`);
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch {
      if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.');
      if (timeout.aborted) throw new AiError('timeout', `${server} took too long to answer.`);
      throw down();
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 300);
      // the dev proxy answers 500/502/504 with no JSON body when the server behind it is down
      if (response.status >= 500 && !detail.trim().startsWith('{')) throw down();
      throw new AiError('failed', `${server} error ${response.status}: ${detail}`);
    }
    return response;
  }

  private ollama(path: string, body?: object, signal?: AbortSignal, timeoutMs: number = AI_CONFIG.limits.chatTimeoutMs): Promise<Response> {
    const init: RequestInit = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    return this.request(`${AI_CONFIG.ollamaBase}${path}`, init, timeoutMs, signal, 'Ollama');
  }

  private comfy(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
    return this.request(`${AI_CONFIG.comfyBase}${path}`, init, 30_000, signal, 'ComfyUI');
  }

  private comfyPost(path: string, body: object, signal?: AbortSignal): Promise<Response> {
    return this.comfy(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, signal);
  }

  // ---- Ollama ----

  async modelName(key: AiModelKey): Promise<string> {
    if (!this.installed) {
      const tags = (await (await this.ollama('/api/tags', undefined, undefined, 10_000)).json()) as { models?: { name: string }[] };
      this.installed = (tags.models ?? []).map((m) => m.name);
    }
    const name = AI_CONFIG.models[key].find((n) => this.installed!.includes(n));
    if (!name) {
      this.installed = null;
      throw new AiError('unavailable', `The model ${AI_CONFIG.models[key][0]} is not installed in Ollama.`);
    }
    return name;
  }

  chat(options: ChatOptions): Promise<ChatMessage> {
    return this.gpu.run(async () => {
      const body = {
        model: await this.modelName(options.model),
        messages: options.messages,
        stream: false,
        think: false,
        format: options.format,
        tools: options.tools,
        keep_alive: '3m',
        options: { num_ctx: AI_CONFIG.limits.numCtx, temperature: options.format ? 0.2 : 0.4 },
      };
      const result = (await (await this.ollama('/api/chat', body, options.signal)).json()) as { message?: ChatMessage };
      if (!result.message) throw new AiError('invalid-output', 'The model returned no answer.');
      return result.message;
    }, options.signal);
  }

  embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    return this.gpu.run(async () => {
      const body = { model: await this.modelName('embedding'), input: texts, keep_alive: '1m' };
      const result = (await (await this.ollama('/api/embed', body, signal)).json()) as { embeddings?: number[][] };
      if (result.embeddings?.length !== texts.length) throw new AiError('invalid-output', 'The embedding model returned an incomplete answer.');
      return result.embeddings;
    }, signal);
  }

  /** Free the GPU before image generation. Call only from inside a GPU job. */
  async unloadOllama(): Promise<void> {
    try {
      const running = (await (await this.ollama('/api/ps', undefined, undefined, 10_000)).json()) as { models?: { name: string }[] };
      for (const m of running.models ?? []) await this.ollama('/api/generate', { model: m.name, keep_alive: 0 }, undefined, 30_000);
    } catch {
      /* Ollama not running: nothing is holding the GPU on its side */
    }
  }

  async health(): Promise<Health> {
    this.installed = null;
    const health: Health = { ollama: false, models: { agent: null, vision: null, embedding: null }, comfy: true, checkpoint: false };
    for (const key of ['agent', 'vision', 'embedding'] as const) {
      try {
        health.models[key] = await this.modelName(key);
        health.ollama = true;
      } catch (e) {
        if (e instanceof AiError && e.message.includes('not installed')) health.ollama = true;
      }
    }
    try {
      const info = (await (await this.comfy('/object_info/CheckpointLoaderSimple')).json()) as {
        CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: unknown[] } } };
      };
      const names = info.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
      health.checkpoint = Array.isArray(names) && names.includes(AI_CONFIG.checkpoint);
    } catch {
      health.comfy = false;
    }
    return health;
  }

  // ---- ComfyUI ----

  async upload(image: Blob, name: string, signal?: AbortSignal): Promise<string> {
    const form = new FormData();
    form.append('image', image, name);
    form.append('overwrite', 'true');
    const saved = (await (await this.comfy('/upload/image', { method: 'POST', body: form }, signal)).json()) as { name?: string; subfolder?: string };
    if (!saved.name) throw new AiError('failed', 'ComfyUI did not accept the image.');
    return saved.subfolder ? `${saved.subfolder}/${saved.name}` : saved.name;
  }

  async queuePrompt(prompt: object, signal?: AbortSignal): Promise<string> {
    const result = (await (await this.comfyPost('/prompt', { prompt }, signal)).json()) as { prompt_id?: string };
    if (!result.prompt_id) throw new AiError('failed', 'ComfyUI rejected the workflow.');
    return result.prompt_id;
  }

  /** null while the job is still queued or running. */
  async history(promptId: string, signal?: AbortSignal): Promise<{ files: ComfyFile[]; error: string } | null> {
    const all = (await (await this.comfy(`/history/${encodeURIComponent(promptId)}`, {}, signal)).json()) as Record<
      string,
      { outputs?: Record<string, { images?: ComfyFile[] }>; status?: { status_str?: string } }
    >;
    const entry = all[promptId];
    if (!entry) return null;
    const files = Object.values(entry.outputs ?? {}).flatMap((o) => o.images ?? []);
    return { files, error: entry.status?.status_str === 'error' ? 'ComfyUI could not finish this job. Check its console for the reason.' : '' };
  }

  async isRunning(promptId: string, signal?: AbortSignal): Promise<boolean> {
    const queue = (await (await this.comfy('/queue', {}, signal)).json()) as { queue_running?: unknown[][] };
    return !!queue.queue_running?.some((job) => job[1] === promptId);
  }

  async view(file: ComfyFile, signal?: AbortSignal): Promise<Blob> {
    const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder, type: file.type });
    return (await this.comfy(`/view?${query.toString()}`, {}, signal)).blob();
  }

  /** Remove our job from the queue; interrupt only if it is the one running. */
  async cancelPrompt(promptId: string): Promise<void> {
    await this.comfyPost('/queue', { delete: [promptId] });
    if (await this.isRunning(promptId)) await this.comfyPost('/interrupt', { prompt_id: promptId });
  }

  async freeComfy(): Promise<void> {
    await this.comfyPost('/free', { unload_models: true, free_memory: true }).catch(() => undefined);
  }
}
