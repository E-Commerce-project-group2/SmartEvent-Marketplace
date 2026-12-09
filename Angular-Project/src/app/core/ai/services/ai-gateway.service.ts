import { Injectable } from '@angular/core';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import type { AiModelKey, AiStatus, ChatMessage, Health, Schema } from '../models/ai.models';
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
  /** Receives the answer text as it is produced (Ollama streaming). The returned message is still the complete, final one. */
  onToken?: (text: string) => void;
  /** Overrides the default chat timeout. */
  timeoutMs?: number;
}

/** The ONLY place that talks to Ollama and ComfyUI. */
@Injectable({ providedIn: 'root' })
export class AiGatewayService {
  readonly gpu = new GpuQueue(AI_CONFIG.limits.maxQueuedJobs);
  private installed: string[] | null = null;
  private installedAt = 0;
  /** True from the moment an image job has used ComfyUI until its models are freed for the language models. */
  private comfyHoldsGpu = false;
  private lastChatModel = '';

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
    return this.request(`${AI_CONFIG.comfyBase}${path}`, init, AI_CONFIG.limits.comfyRequestTimeoutMs, signal, 'ComfyUI');
  }

  private comfyPost(path: string, body: object, signal?: AbortSignal): Promise<Response> {
    return this.comfy(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, signal);
  }

  // ---- Ollama ----

  async modelName(key: AiModelKey): Promise<string> {
    if (!this.installed || Date.now() - this.installedAt > AI_CONFIG.limits.modelListTtlMs) {
      const tags = (await (await this.ollama('/api/tags', undefined, undefined, AI_CONFIG.limits.healthTimeoutMs)).json()) as { models?: { name: string }[] };
      this.installed = (tags.models ?? []).map((m) => m.name);
      this.installedAt = Date.now();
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
      await this.freeComfyIfHeld();
      const model = await this.modelName(options.model);
      if (AI_CONFIG.unloadOnModelSwitch && this.lastChatModel && this.lastChatModel !== model) {
        // the small embedding model fits next to either chat model and is needed for the next question
        await this.unloadOllama(AI_CONFIG.models.embedding.filter((n) => this.installed?.includes(n)));
      }
      this.lastChatModel = model;
      const stream = !!options.onToken;
      const body = {
        model,
        messages: options.messages,
        stream,
        think: false,
        format: options.format,
        tools: options.tools,
        keep_alive: AI_CONFIG.keepAlive.chat,
        options: { num_ctx: AI_CONFIG.limits.numCtx, temperature: options.format ? 0.2 : 0.4 },
      };
      const response = await this.ollama('/api/chat', body, options.signal, options.timeoutMs);
      const message = stream ? await this.readStream(response, options.onToken!, options.signal) : ((await response.json()) as { message?: ChatMessage }).message;
      if (!message) throw new AiError('invalid-output', 'The model returned no answer.');
      return message;
    }, options.signal);
  }

  /** Ollama streams one JSON object per line. Text goes to onToken as it arrives; tool calls are collected. */
  private async readStream(response: Response, onToken: (text: string) => void, signal?: AbortSignal): Promise<ChatMessage | undefined> {
    const reader = response.body?.getReader();
    if (!reader) return undefined;
    const decoder = new TextDecoder();
    const message: ChatMessage = { role: 'assistant', content: '' };
    let buffer = '';
    const take = (line: string) => {
      if (!line.trim()) return;
      const part = JSON.parse(line) as { message?: ChatMessage; error?: string };
      if (part.error) throw new AiError('failed', `Ollama: ${part.error.slice(0, 300)}`);
      message.content += part.message?.content ?? '';
      if (part.message?.tool_calls?.length) message.tool_calls = [...(message.tool_calls ?? []), ...part.message.tool_calls];
      if (part.message?.content) onToken(part.message.content);
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(take);
      }
      take(buffer);
    } catch (e) {
      if (e instanceof AiError) throw e;
      if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.');
      if (e instanceof DOMException && e.name === 'TimeoutError') throw new AiError('timeout', 'Ollama took too long to answer.');
      throw new AiError('unavailable', 'The connection to Ollama was lost while it was answering.');
    }
    return message;
  }

  embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    return this.gpu.run(async () => {
      await this.freeComfyIfHeld();
      const body = { model: await this.modelName('embedding'), input: texts, keep_alive: AI_CONFIG.keepAlive.embedding };
      const result = (await (await this.ollama('/api/embed', body, signal)).json()) as { embeddings?: number[][] };
      if (result.embeddings?.length !== texts.length) throw new AiError('invalid-output', 'The embedding model returned an incomplete answer.');
      return result.embeddings;
    }, signal);
  }

  /** Free the GPU before image generation (or a model switch). Call only from inside a GPU job. `keep` names stay loaded. */
  async unloadOllama(keep: string[] = []): Promise<void> {
    try {
      for (const name of (await this.loadedModels()).filter((n) => !keep.includes(n))) await this.ollama('/api/generate', { model: name, keep_alive: 0 }, undefined, 30_000);
    } catch {
      /* Ollama not running: nothing is holding the GPU on its side */
    }
  }

  /** Models loaded in GPU memory right now (empty when Ollama is not running). */
  async loadedModels(): Promise<string[]> {
    try {
      const running = (await (await this.ollama('/api/ps', undefined, undefined, AI_CONFIG.limits.healthTimeoutMs)).json()) as { models?: { name: string }[] };
      return (running.models ?? []).map((m) => m.name);
    } catch {
      return [];
    }
  }

  /** Health plus what is loaded and how many jobs wait for the GPU. Read only: it never loads a model. */
  async status(): Promise<AiStatus> {
    return { ...(await this.health()), loaded: await this.loadedModels(), queued: this.gpu.pending };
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

  /**
   * Stop our job wherever it is: waiting (removed from the queue) or already running (interrupted). A job can move from
   * waiting to running between the two requests, so the state is checked again until our job is gone.
   */
  async cancelPrompt(promptId: string): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt++) {
      await this.comfyPost('/queue', { delete: [promptId] });
      const queue = (await (await this.comfy('/queue')).json()) as { queue_running?: unknown[][]; queue_pending?: unknown[][] };
      const running = !!queue.queue_running?.some((job) => job[1] === promptId);
      const pending = !!queue.queue_pending?.some((job) => job[1] === promptId);
      if (running) await this.comfyPost('/interrupt', { prompt_id: promptId });
      if (!running && !pending) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  /** Call from inside an image job: ComfyUI keeps its models loaded (a second image starts faster) until a language model needs the GPU. */
  markComfyUsed(): void {
    this.comfyHoldsGpu = true;
  }

  private async freeComfyIfHeld(): Promise<void> {
    if (!this.comfyHoldsGpu) return;
    await this.freeComfy();
  }

  async freeComfy(): Promise<void> {
    this.comfyHoldsGpu = false;
    await this.comfyPost('/free', { unload_models: true, free_memory: true }).catch(() => undefined);
  }
}
