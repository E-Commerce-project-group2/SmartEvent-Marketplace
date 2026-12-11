import { SupplierQualityService } from '../../integration/supplier-quality.service';
import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { AuthorizationService } from '../../auth/authorization.service';
import { AiAgentService } from './ai-agent.service';
import type { StructuredRequest } from './ai-agent.service';
import { AiCartService } from '../../integration/ai-cart-proposal';
import type { CartAddOutcome, CartProposal, CartProposalInput, ProposalCheck } from '../../integration/ai-cart-proposal';
import type { WriteOutcome } from '../../integration/ai-workspace.service';
import { AiWorkspaceService } from '../../integration/ai-workspace.service';
import { AiCatalogService } from './ai-catalog.service';
import { AiGatewayService } from './ai-gateway.service';
import { AiImageGenerationService } from './ai-image-generation.service';
import type { ImageRequest, ImageResult } from './ai-image-generation.service';
import { AiMemoryService } from './ai-memory.service';
import { AiRagService } from './ai-rag.service';
import { AiSecurityService } from './ai-security.service';
import { AiVisionService } from './ai-vision.service';
import { AI_CAPABILITIES } from '../config/capabilities';
import { AI_CONFIG } from '../config/ai.config';
import { AI_FEATURES } from '../config/features';
import { ASSISTANT, BASE, IMAGE_PROMPT, SUPPORT } from '../prompts/prompts';
import { AiError } from '../models/ai.models';
import type { AgentReply, AiContext, AiStatus, ChatMessage, Health, Schema } from '../models/ai.models';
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

const REFUSALS: Record<string, string> = {
  privilege: 'I cannot change anyone\'s role or permissions. Roles are decided by the platform administrators.',
  account: 'I cannot approve, reject, suspend or change accounts or companies. Only a signed-in administrator can do that in the admin pages.',
  payment: 'I cannot take, skip, waive or refund payments, or bypass an approval. Payments and approvals follow the normal checkout and admin steps.',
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
  /** Typed image analysis: product(), condition(), venue(), eventPlanning(), searchQuery() and analyze(). */
  readonly eyes = inject(AiVisionService);
  readonly security = inject(AiSecurityService);
  readonly rag = inject(AiRagService);
  readonly catalog = inject(AiCatalogService);

  private readonly cartAccess = inject(AiCartService);
  private readonly workspace = inject(AiWorkspaceService);
  private readonly tools = buildTools({
    catalog: this.catalog,
    cart: this.cartAccess,
    workspace: this.workspace,
    quality: inject(SupplierQualityService),
    image: async (description, _userId, signal) => (await this.picture(description, { signal })).url,
  });

  constructor() {
    // Signing out or switching account removes every saved conversation of the old one from this tab.
    try {
      effect(() => {
        if (!this.auth.ready()) return; // until the saved session is checked "nobody" would wipe the history on every reload
        const user = this.auth.user();
        this.scopeTo(user?.id ?? '', user?.companyId ?? null);
      });
    } catch {
      // no effect scheduler (plain unit tests): context() still drops other accounts' conversations on the next call
    }
  }

  private scopedTo = '';
  /** Everything kept for another account or company (conversations, task notes, private vectors) is dropped. */
  private scopeTo(userId: string, companyId: string | null): void {
    const scope = `${userId}|${companyId ?? ''}`;
    this.memory.keepOnly(userId, companyId);
    if (scope !== this.scopedTo) this.rag.forgetPrivate();
    this.scopedTo = scope;
  }

  /** Light check for reading or clearing your own history. Use authorized() before anything that calls a model or a tool. */
  context(): AiContext {
    const user = this.auth.user();
    if (!user || user.status !== 'active') throw new AiError('input', 'Please sign in first.');
    this.scopeTo(user.id, user.companyId ?? null); // another account's conversation never stays behind
    return { userId: user.id, role: user.role, companyId: user.companyId };
  }

  /**
   * The context for a model call: AuthorizationService.aiContext() is the only source. It re-reads the account from the
   * API, so a suspended, rejected or unapproved account, or one the API cannot confirm, is refused here.
   */
  async authorized(): Promise<AiContext> {
    const ai = await this.authz.aiContext();
    if (!ai) throw new AiError('input', 'The assistant is not available for this account.');
    this.scopeTo(ai.userId, ai.companyId);
    return { userId: ai.userId, role: ai.role, companyId: ai.companyId, capabilities: ai.capabilities, serviceCategorySlug: ai.serviceCategorySlug };
  }

  /**
   * Card actions on AI results (customers only). The customer's click is the confirmation; every price, stock figure and date is read
   * again from the real records by AiCartService and AiWorkspaceService, never taken from the model.
   */
  async previewCart(input: CartProposalInput): Promise<ProposalCheck> {
    await this.customerId();
    return this.cartAccess.propose(input);
  }
  async addToCart(input: CartProposalInput, shown: CartProposal): Promise<CartAddOutcome> {
    return this.cartAccess.add(await this.customerId(), input, shown);
  }
  async myOpenEvents(): Promise<{ id: string; name: string; date: string }[]> {
    return this.workspace.openEvents(await this.customerId());
  }
  async addToEvent(eventId: string, requirement: { label: string; category: string; quantity: number; notes?: string }): Promise<WriteOutcome> {
    return this.workspace.addRequirement(await this.customerId(), eventId, requirement);
  }
  async saveEventSchedule(eventId: string, items: { start: string; end: string; title: string; speaker?: string; kind: string }[]): Promise<WriteOutcome> {
    return this.workspace.saveSchedule(await this.customerId(), eventId, items);
  }
  async eventFacts(eventId: string) {
    return this.workspace.eventFacts(await this.customerId(), eventId);
  }
  private async customerId(): Promise<string> {
    const ctx = await this.authorized();
    if (ctx.role !== 'customer') throw new AiError('input', 'Only customers can add items to a cart or an event.');
    return ctx.userId;
  }

  features() {
    const role = this.auth.user()?.role;
    return AI_FEATURES.filter((f) => role && f.roles.includes(role));
  }

  health(): Promise<Health> {
    return this.gateway.health();
  }

  /** Health, the models loaded in GPU memory and the number of queued jobs. Needs no sign-in and reveals no user data. */
  status(): Promise<AiStatus> {
    return this.gateway.status();
  }

  /** What the engine offers, for the team's integrations: method, model, roles and limits of each capability. */
  readonly capabilities = AI_CAPABILITIES;

  /** Frees the memory of a generated image once the page no longer shows it. */
  releaseImage(result: { url: string }): void {
    this.images.release(result);
  }

  /** A small note about the task in progress, kept for this account and company in this tab only. Never put secrets in it. */
  rememberTask(name: string, note: string): void {
    const ctx = this.context();
    this.memory.setTask(ctx.userId, name, this.security.clean(note, 1500), ctx.companyId);
  }
  recallTask(name: string): string {
    const ctx = this.context();
    return this.memory.task(ctx.userId, name, ctx.companyId);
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
    const ctx = this.context();
    return this.memory.history(ctx.userId, scope, ctx.companyId);
  }

  forget(scope: 'assistant' | 'support'): void {
    const ctx = this.context();
    this.memory.clear(ctx.userId, scope, ctx.companyId);
  }

  async chat(
    scope: 'assistant' | 'support',
    text: string,
    options: { confirm: (tool: string, args: Record<string, unknown>) => Promise<boolean>; signal?: AbortSignal; onToken?: (text: string) => void },
  ): Promise<AgentReply & { sources: string[]; flagged: boolean }> {
    const ctx = await this.authorized();
    const question = this.security.requireText(text, 'a message');
    const flagged = this.security.looksLikeInjection(question);
    const refused = this.security.forbiddenIntent(question);
    if (refused) {
      // no model is asked: these requests are refused the same way every time
      const reply = REFUSALS[refused]!;
      this.memory.appendIn(ctx.userId, ctx.companyId, scope, [{ role: 'user', content: question }, { role: 'assistant', content: reply }]);
      return { text: reply, cards: [], imageUrl: '', navigate: '', toolsUsed: [], imageLabel: '', failedTools: [], unverifiedAmounts: [], sources: [], flagged: true };
    }
    let hits: Awaited<ReturnType<AiRagService['search']>> = [];
    let searchFailed = false;
    try {
      hits = await this.rag.search(question, 4, options.signal, ctx.role);
    } catch (e) {
      if (e instanceof AiError && e.code === 'cancelled') throw e;
      searchFailed = true; // the knowledge search is optional for shopping help; support must not answer without it
      if (scope === 'support') throw e;
    }
    const system = `${scope === 'support' ? SUPPORT : ASSISTANT}\nToday is ${new Date().toISOString().slice(0, 10)}. The user's role is ${ctx.role}.`;
    const note = searchFailed
      ? 'The knowledge base could not be searched right now. Do not state any platform policy.'
      : scope === 'support' && !hits.length
        ? 'No section of the knowledge base matches this question. Say you do not have this information and suggest the Contact page. Do not guess.'
        : '';
    const knowledge: ChatMessage[] = hits.length
      ? [{ role: 'system', content: this.security.untrusted('knowledge base', hits.map((h) => `[${h.source}] ${this.security.neutralize(h.text)}`).join('\n\n')) }]
      : note
        ? [{ role: 'system', content: note }]
        : [];
    const examples = scope === 'assistant' ? await this.examples() : [];
    const reply = await this.agent.run({
      messages: [{ role: 'system', content: system }, ...examples, ...this.history(scope), ...knowledge, { role: 'user', content: question }],
      // support can only look things up and navigate
      tools: scope === 'support' ? this.tools.filter((t) => t.name === 'get_order_status' || t.name === 'navigate_to_page') : this.tools,
      ctx,
      // the account is read again from the API before a tool runs: same person, same role, same company, still allowed
      revalidate: async () => {
        const now = await this.authz.aiContext();
        return !!now && now.userId === ctx.userId && now.role === ctx.role && now.companyId === ctx.companyId && now.capabilities.includes('ai:use');
      },
      confirm: options.confirm,
      onToken: options.onToken,
      signal: options.signal,
    });
    this.memory.appendIn(ctx.userId, ctx.companyId, scope, [{ role: 'user', content: question }, { role: 'assistant', content: reply.text }]);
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
