import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { AiSecurityService } from './ai-security.service';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import type { AgentReply, AiCard, AiContext, ChatMessage, Schema, ToolDefinition } from '../models/ai.models';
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
  /** Asked right before every tool runs: false when the account changed or lost access since the run started. */
  revalidate?: () => Promise<boolean>;
  signal?: AbortSignal;
}

/** Structured output with validation, and the bounded function-calling loop. */
@Injectable({ providedIn: 'root' })
export class AiAgentService {
  private readonly gateway = inject(AiGatewayService);
  private readonly security = inject(AiSecurityService);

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
    let imageUrl = '';
    let navigate = '';

    for (let round = 0; round <= AI_CONFIG.limits.maxToolRounds; round++) {
      const last = round === AI_CONFIG.limits.maxToolRounds;
      const reply = await this.gateway.chat({ model: 'agent', messages, tools: last ? undefined : specs, signal: run.signal });
      const calls = reply.tool_calls ?? [];
      if (!calls.length || last) {
        return { text: reply.content.trim() || 'I could not finish this request. Please rephrase it.', cards: cards.slice(0, 8), imageUrl, navigate, toolsUsed };
      }
      messages.push(reply);
      for (const call of calls.slice(0, 4)) {
        const { name, arguments: args = {} } = call.function;
        const answer = (data: unknown) =>
          messages.push({ role: 'tool', tool_name: name, content: this.security.untrusted(name, JSON.stringify(data).slice(0, AI_CONFIG.limits.maxToolResultChars)) });
        const tool = allowed.find((t) => t.name === name);
        if (!tool) {
          answer({ error: 'Unknown tool or not allowed for this account.' });
          continue;
        }
        if (tool.unavailable) {
          answer({ available: false, reason: tool.unavailable });
          continue;
        }
        const errors = validate(args, tool.parameters);
        if (errors.length) {
          answer({ error: 'Missing or invalid arguments. Ask the user for them.', details: errors });
          continue;
        }
        if (tool.needsConfirm && !(await run.confirm(name, args))) {
          answer({ cancelled: true, reason: 'The user did not confirm. Do not retry.' });
          continue;
        }
        // each tool call is authorized again on its own: the account may have been suspended while the model was thinking
        if (!this.security.canUseTool(tool, run.ctx) || (run.revalidate && !(await run.revalidate()))) {
          throw new AiError('input', 'Your account can no longer use the assistant. Sign in again.');
        }
        try {
          const result = await tool.execute(args, run.ctx, run.signal);
          toolsUsed.push(name);
          cards.push(...(result.cards ?? []));
          imageUrl = result.imageUrl ?? imageUrl;
          navigate = result.navigate ?? navigate;
          answer(result.data);
        } catch (e) {
          if (e instanceof AiError && e.code === 'cancelled') throw e;
          answer({ error: e instanceof Error ? e.message : 'The tool failed.' });
        }
      }
    }
    throw new AiError('failed', 'The assistant could not finish.'); // unreachable: the last round returns
  }
}
