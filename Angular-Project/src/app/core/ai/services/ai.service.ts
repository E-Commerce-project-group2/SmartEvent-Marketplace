import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { AuthorizationService } from '../../auth/authorization.service';
import { AiAgentService } from './ai-agent.service';
import type { StructuredRequest } from './ai-agent.service';
import { AiCatalogService } from './ai-catalog.service';
import { AiGatewayService } from './ai-gateway.service';
import { AiImageGenerationService } from './ai-image-generation.service';
import type { ImageRequest, ImageResult } from './ai-image-generation.service';
import { AiMemoryService } from './ai-memory.service';
import { AiRagService } from './ai-rag.service';
import { AiSecurityService } from './ai-security.service';
import { AiVisionService } from './ai-vision.service';
import { AI_CONFIG } from '../config/ai.config';
import { AI_FEATURES } from '../config/features';
import { ASSISTANT, BASE, IMAGE_PROMPT, SUPPORT } from '../prompts/prompts';
import { AiError } from '../models/ai.models';
import type { AgentReply, AiContext, ChatMessage, Health, Schema } from '../models/ai.models';
import { buildTools } from '../tools/registry';
import { obj, str } from '../validators/schema';

export interface Weather {
  rainChance: number;
  maxTemp: number;
  minTemp: number;
  windKmh: number;
}

/** Governorate centres, used only to ask the public forecast service. */
export const PLACES: Record<string, [number, number]> = {
  Amman: [31.95, 35.93], Zarqa: [32.07, 36.09], Irbid: [32.55, 35.85], Balqa: [32.04, 35.73], Madaba: [31.72, 35.79], Karak: [31.18, 35.7],
  Tafilah: [30.84, 35.6], Maan: [30.19, 35.73], Aqaba: [29.53, 35.01], Jerash: [32.28, 35.9], Ajloun: [32.33, 35.75], Mafraq: [32.34, 36.2],
};

/** The ONLY AI entry point for pages and components. */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthorizationService);
  private readonly http = inject(HttpClient);
  private readonly agent = inject(AiAgentService);
  private readonly gateway = inject(AiGatewayService);
  private readonly images = inject(AiImageGenerationService);
  private readonly memory = inject(AiMemoryService);
  private readonly eyes = inject(AiVisionService);
  readonly security = inject(AiSecurityService);
  readonly rag = inject(AiRagService);
  readonly catalog = inject(AiCatalogService);

  private readonly tools = buildTools({
    catalog: this.catalog,
    image: async (description, _userId, signal) => (await this.picture(description, { signal })).url,
  });

  constructor() {
    // Signing out or switching account removes every saved conversation of the old one from this tab.
    try {
      effect(() => {
        if (!this.auth.ready()) return; // until the saved session is checked "nobody" would wipe the history on every reload
        this.memory.keepOnly(this.auth.user()?.id ?? '');
      });
    } catch {
      // no effect scheduler (plain unit tests): context() still drops other accounts' conversations on the next call
    }
  }

  /** Light check for reading or clearing your own history. Use authorized() before anything that calls a model or a tool. */
  context(): AiContext {
    const user = this.auth.user();
    if (!user || user.status !== 'active') throw new AiError('input', 'Please sign in first.');
    this.memory.keepOnly(user.id); // another account's conversation never stays behind
    return { userId: user.id, role: user.role, companyId: user.companyId };
  }

  /**
   * The context for a model call: AuthorizationService.aiContext() is the only source. It re-reads the account from the
   * API, so a suspended, rejected or unapproved account, or one the API cannot confirm, is refused here.
   */
  async authorized(): Promise<AiContext> {
    const ai = await this.authz.aiContext();
    if (!ai) throw new AiError('input', 'The assistant is not available for this account.');
    this.memory.keepOnly(ai.userId);
    return { userId: ai.userId, role: ai.role, companyId: ai.companyId, capabilities: ai.capabilities, serviceCategorySlug: ai.serviceCategorySlug };
  }

  features() {
    const role = this.auth.user()?.role;
    return AI_FEATURES.filter((f) => role && f.roles.includes(role));
  }

  health(): Promise<Health> {
    return this.gateway.health();
  }

  structured<T>(request: Omit<StructuredRequest, 'system'> & { system: string }): Promise<T> {
    return this.agent.structured<T>({ ...request, system: `${BASE}\n${request.system}` });
  }

  vision<T>(task: string, images: string[], schema: Schema, signal?: AbortSignal): Promise<T> {
    return this.eyes.analyze<T>(task, images, schema, signal);
  }

  async generate(request: Omit<ImageRequest, 'userId'>): Promise<ImageResult> {
    return this.images.generate({ ...request, userId: (await this.authorized()).userId });
  }

  /** Any-language description → English SDXL prompt → image. */
  async picture(description: string, options: Partial<Omit<ImageRequest, 'userId'>> = {}): Promise<ImageResult> {
    options.onStatus?.('Writing the image prompt…');
    const { prompt } = await this.structured<{ prompt: string }>({ system: IMAGE_PROMPT, user: this.security.requireText(description), schema: obj({ prompt: str() }), signal: options.signal });
    return this.generate({ workflow: 'text-to-image', ...options, prompt });
  }

  history(scope: 'assistant' | 'support'): ChatMessage[] {
    return this.memory.history(this.context().userId, scope);
  }

  forget(scope: 'assistant' | 'support'): void {
    this.memory.clear(this.context().userId, scope);
  }

  async chat(
    scope: 'assistant' | 'support',
    text: string,
    options: { confirm: (tool: string, args: Record<string, unknown>) => Promise<boolean>; signal?: AbortSignal },
  ): Promise<AgentReply & { sources: string[]; flagged: boolean }> {
    const ctx = await this.authorized();
    const question = this.security.requireText(text, 'a message');
    const flagged = this.security.looksLikeInjection(question);
    const hits = await this.rag.search(question, 4, options.signal);
    const system = `${scope === 'support' ? SUPPORT : ASSISTANT}\nToday is ${new Date().toISOString().slice(0, 10)}. The user's role is ${ctx.role}.`;
    const knowledge: ChatMessage[] = hits.length
      ? [{ role: 'system', content: this.security.untrusted('knowledge base', hits.map((h) => `[${h.source}] ${h.text}`).join('\n\n')) }]
      : [];
    const examples = scope === 'assistant' ? await this.examples() : [];
    const reply = await this.agent.run({
      messages: [{ role: 'system', content: system }, ...examples, ...this.history(scope), ...knowledge, { role: 'user', content: question }],
      // support can only look things up and navigate
      tools: scope === 'support' ? this.tools.filter((t) => t.name === 'get_order_status' || t.name === 'navigate_to_page') : this.tools,
      ctx,
      revalidate: async () => (await this.authz.aiContext())?.userId === ctx.userId,
      confirm: options.confirm,
      signal: options.signal,
    });
    this.memory.append(ctx.userId, scope, { role: 'user', content: question }, { role: 'assistant', content: reply.text });
    return { ...reply, sources: [...new Set(hits.map((h) => h.source))], flagged };
  }

  private examplesCache: ChatMessage[] | null = null;
  private async examples(): Promise<ChatMessage[]> {
    if (!this.examplesCache) {
      try {
        const response = await fetch('ai/examples/examples.json');
        this.examplesCache = response.ok ? ((await response.json()) as ChatMessage[]) : [];
      } catch {
        this.examplesCache = [];
      }
    }
    return this.examplesCache;
  }

  /** Forecast from open-meteo.com (only coordinates and a date are sent); null when it does not cover the date. */
  async weather(place: string, date: string): Promise<Weather | null> {
    const at = PLACES[place];
    const ahead = (Date.parse(date) - Date.now()) / 86_400_000;
    if (!at || !(ahead > -1 && ahead <= 15)) return null;
    const params = { latitude: at[0], longitude: at[1], start_date: date, end_date: date, timezone: 'auto', daily: 'precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max' };
    try {
      const raw = await firstValueFrom(this.http.get<{ daily?: Record<string, number[]> }>('https://api.open-meteo.com/v1/forecast', { params }).pipe(timeout(15_000)));
      const first = (k: string) => raw.daily?.[k]?.[0];
      const maxTemp = first('temperature_2m_max');
      const minTemp = first('temperature_2m_min');
      if (typeof maxTemp !== 'number' || typeof minTemp !== 'number') return null;
      return { maxTemp, minTemp, rainChance: first('precipitation_probability_max') ?? 0, windKmh: first('wind_speed_10m_max') ?? 0 };
    } catch {
      return null;
    }
  }

  readonly limits = AI_CONFIG.limits;
}
