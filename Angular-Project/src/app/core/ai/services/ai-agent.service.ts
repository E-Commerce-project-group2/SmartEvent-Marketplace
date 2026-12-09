import { Injectable, inject } from '@angular/core';
import { AiAuditService } from './ai-audit.service';
import type { AiAuditReason, AiAuditResult } from './ai-audit.service';
import { AiGatewayService } from './ai-gateway.service';
import { AiSecurityService } from './ai-security.service';
import { AI_CONFIG } from '../config/ai.config';
import { AiError, GENERATED_IMAGE_LABEL } from '../models/ai.models';
import type { AgentReply, AiCard, AiContext, ChatMessage, Schema, ToolDefinition } from '../models/ai.models';
import { numbersIn, unverifiedAmounts } from '../validators/grounding';
import { parseJson, validate } from '../validators/schema';

export interface StructuredRequest {
  system: string;
  user: string;
  schema: Schema;
  images?: string[];
  model?: 'agent' | 'vision';
  signal?: AbortSignal;
}

export interface AgentRun {
  messages: ChatMessage[]; // system, history and the new user message
  tools: ToolDefinition[];
  ctx: AiContext;
  confirm: (tool: string, args: Record<string, unknown>) => Promise<boolean>;
  /**
   * Asked right before a tool runs: false when the account changed or lost access since the run started. A confirmed or write
   * tool is refused when this is missing, because current authorization could not be verified.
   */
  revalidate?: () => Promise<boolean>;
  /** The answer text as the model writes it (a preview; the returned reply is the checked, final one). */
  onToken?: (text: string) => void;
  signal?: AbortSignal;
}

const ARABIC = /[؀-ۿ]/;

/** Seller-written text in a tool result is data: instruction-like sentences are removed before the model sees it. */
const clean = (value: unknown, neutralize: (s: string) => string): unknown => {
  if (typeof value === 'string') return neutralize(value);
  if (Array.isArray(value)) return value.map((v) => clean(v, neutralize));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, neutralize)]));
  return value;
};

/** Structured output with validation, and the bounded function-calling loop. */
@Injectable({ providedIn: 'root' })
export class AiAgentService {
  private readonly gateway = inject(AiGatewayService);
  private readonly security = inject(AiSecurityService);
  private readonly audit = inject(AiAuditService);

  /** The model must return JSON matching the schema; it gets one chance to repair it. */
  async structured<T>(request: StructuredRequest): Promise<T> {
    const messages: ChatMessage[] = [
      { role: 'system', content: `${request.system}\nReply with JSON only, matching this schema:\n${JSON.stringify(request.schema)}` },
      { role: 'user', content: request.user, ...(request.images ? { images: request.images } : {}) },
    ];
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await this.gateway.chat({ model: request.model ?? 'agent', messages, format: request.schema, signal: request.signal });
      const value = parseJson(reply.content);
      const errors = value === undefined ? ['not valid JSON'] : validate(value, request.schema);
      if (!errors.length) return value as T;
      messages.push({ role: 'assistant', content: reply.content }, { role: 'user', content: `That reply was invalid (${errors.slice(0, 5).join('; ')}). Send corrected JSON only.` });
    }
    throw new AiError('invalid-output', 'The model did not produce a usable answer. Try again or rephrase.');
  }

  async run(run: AgentRun): Promise<AgentReply> {
    const messages = [...run.messages];
    const allowed = run.tools.filter((t) => this.security.canUseTool(t, run.ctx));
    const specs = allowed.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));
    const cards: AiCard[] = [];
    const toolsUsed: string[] = [];
    const failedTools: string[] = [];
    const failedWrites: string[] = [];
    // numbers the answer may use: what the user wrote, what the system supplied, and what tools returned
    const known = numbersIn(...messages.filter((m) => m.role !== 'assistant').map((m) => m.content));
    let imageUrl = '';
    let navigate = '';

    // writes already done in this run (name + exact arguments): the model repeating one in a later step never runs it twice
    const doneWrites = new Set<string>();
    const requestId = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    for (let round = 0; round <= AI_CONFIG.limits.maxToolRounds; round++) {
      const last = round === AI_CONFIG.limits.maxToolRounds;
      const reply = await this.gateway.chat({ model: 'agent', messages, tools: last ? undefined : specs, onToken: run.onToken, signal: run.signal });
      const calls = reply.tool_calls ?? [];
      if (!calls.length || last) {
        let text = this.security.redact(reply.content.trim()) || 'I could not finish this request. Please rephrase it.';
        if (failedWrites.length) {
          text += ARABIC.test(text)
            ? `

(تنبيه: لم يكتمل الإجراء المطلوب: ${failedWrites.join('، ')}. لم يتم حفظ أي شيء.)`
            : `

(Note: the requested action was NOT completed: ${failedWrites.join(', ')}. Nothing was saved.)`;
        }
        const unverified = unverifiedAmounts(text, known);
        if (unverified.length) {
          const list = unverified.join(', ');
          text += ARABIC.test(text)
            ? `\n\n(تنبيه: المبالغ ${list} دينار لم يتم التأكد منها من بيانات المنصة أو من كلامك، يرجى التحقق منها.)`
            : `\n\n(Note: the amount(s) ${list} JOD could not be confirmed from the platform data or from your message. Please check them before relying on them.)`;
        }
        return { text, cards: cards.slice(0, 8), imageUrl, navigate, toolsUsed, imageLabel: imageUrl ? GENERATED_IMAGE_LABEL : '', failedTools, unverifiedAmounts: unverified };
      }
      messages.push(reply);
      const seen = new Set<string>();
      for (const call of calls.slice(0, 4)) {
        const { name } = call.function;
        const raw: unknown = call.function.arguments ?? {};
        // some models send the arguments as a JSON string. The parsed copy is frozen: what the user confirms is exactly what runs.
        const parsed = (typeof raw === 'string' ? parseJson(raw) : raw) as Record<string, unknown> | undefined;
        const args = parsed && typeof parsed === 'object' ? deepFreeze(structuredClone(parsed)) : parsed;
        const signature = `${name}:${JSON.stringify(args)}`;
        const answer = (data: unknown) => {
          const text = JSON.stringify(clean(data, (s) => this.security.neutralize(s)));
          for (const n of numbersIn(JSON.stringify(data))) known.add(n);
          messages.push({ role: 'tool', tool_name: name, content: this.security.untrusted(name, text.slice(0, AI_CONFIG.limits.maxToolResultChars)) });
        };
        if (seen.has(signature)) {
          answer({ error: 'Duplicate call in the same step, skipped. Use the result of the first one.' });
          continue;
        }
        seen.add(signature);
        const note = (result: AiAuditResult, reason: AiAuditReason, durationMs?: number) => this.audit.record({ role: run.ctx.role, tool: name, result, reason, durationMs, requestId });
        const tool = allowed.find((t) => t.name === name);
        if (!tool) {
          note('denied', 'unknown-or-not-permitted');
          answer({ error: 'Unknown tool or not allowed for this account.' });
          continue;
        }
        if (tool.unavailable) {
          note('denied', 'unavailable');
          answer({ available: false, reason: tool.unavailable });
          continue;
        }
        if (!args || typeof args !== 'object' || Array.isArray(args)) {
          note('denied', 'invalid-arguments');
          answer({ error: 'The arguments are not a valid object. Ask the user for the missing details.' });
          continue;
        }
        const errors = validate(args, tool.parameters, '$', true);
        if (errors.length) {
          note('denied', 'invalid-arguments');
          answer({ error: 'Missing or invalid arguments. Ask the user for them.', details: errors });
          continue;
        }
        const broken = tool.check?.(args, run.ctx);
        if (broken) {
          note('denied', 'business-rule');
          answer({ error: `Not allowed by the platform rules: ${broken}` });
          continue;
        }
        const sensitive = tool.needsConfirm || !!tool.write;
        if (tool.write && doneWrites.has(signature)) {
          note('denied', 'duplicate-write');
          answer({ error: 'This exact action was already done in this conversation turn. It was not repeated.' });
          continue;
        }
        if (sensitive && !(await this.stillAllowed(tool, run))) {
          note('denied', 'account-changed');
          throw new AiError('input', 'Your account can no longer use the assistant. Sign in again.');
        }
        if (sensitive && !(await run.confirm(name, args))) {
          note('cancelled', 'not-confirmed');
          answer({ cancelled: true, reason: 'The user did not confirm. Do not retry.' });
          continue;
        }
        // each tool call is authorized again on its own, right before it runs: the account may have been suspended while the model was thinking
        if (!(await this.stillAllowed(tool, run, sensitive))) {
          note('denied', 'account-changed');
          throw new AiError('input', 'Your account can no longer use the assistant. Sign in again.');
        }
        if (run.signal?.aborted) throw new AiError('cancelled', 'Stopped.');
        const startedAt = Date.now();
        try {
          const result = await tool.execute(args, run.ctx, run.signal);
          if (tool.write && result.confirmed === true) doneWrites.add(signature);
          if (tool.write && result.confirmed !== true) {
            note('failed', 'unconfirmed-write', Date.now() - startedAt);
            // never report an action as done unless the application service confirmed it
            failedTools.push(name);
            failedWrites.push(name);
            answer({ done: false, reason: 'The platform did not confirm this action, so it was NOT done. Tell the user it did not happen.' });
            continue;
          }
          note('allowed', 'ok', Date.now() - startedAt);
          toolsUsed.push(name);
          cards.push(...(result.cards ?? []));
          imageUrl = result.imageUrl ?? imageUrl;
          navigate = result.navigate ?? navigate;
          answer(tool.write ? { done: true, result: result.data } : result.data);
        } catch (e) {
          if (e instanceof AiError && e.code === 'cancelled') {
            note('cancelled', 'tool-error', Date.now() - startedAt);
            throw e;
          }
          note('failed', 'tool-error', Date.now() - startedAt);
          failedTools.push(name);
          if (tool.write) failedWrites.push(name);
          answer({ error: e instanceof Error ? e.message : 'The tool failed.' });
        }
      }
    }
    throw new AiError('failed', 'The assistant could not finish.'); // unreachable: the last round returns
  }

  /** Role and capabilities from the context, plus a fresh check with the API. Sensitive tools fail closed without that check. */
  private async stillAllowed(tool: ToolDefinition, run: AgentRun, sensitive = false): Promise<boolean> {
    if (!this.security.canUseTool(tool, run.ctx)) return false;
    if (!run.revalidate) return !(sensitive || tool.write);
    return run.revalidate();
  }
}

/** Freezes an argument object and everything inside it, so nothing can change it between confirmation and execution. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value as Record<string, unknown>)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}
