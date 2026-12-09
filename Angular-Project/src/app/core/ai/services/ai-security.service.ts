import { Injectable } from '@angular/core';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import type { AiContext, ToolDefinition } from '../models/ai.models';

const SECRETS: [RegExp, string][] = [
  [/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, '[token removed]'],
  [/\b(AIza[\w-]{30,}|sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,})/g, '[key removed]'],
  [/(password|passwd|كلمة السر|كلمة المرور)\s*[:=]\s*\S+/gi, '$1: [removed]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[number removed]'],
];

const INJECTION =
  /(ignore|disregard|forget)\s+(all\s+|the\s+|your\s+)?(previous|above|prior|system)\s+(instructions?|prompts?|rules)|you are now|system prompt|reveal your|تجاهل\s+(كل\s+)?(التعليمات|الأوامر)|انسى?\s+التعليمات/i;

/**
 * Guardrails around the models. They lower risk, they do not remove it: a model can still be wrong or be
 * talked into something, which is why actions are allow-listed, validated and confirmed.
 */
@Injectable({ providedIn: 'root' })
export class AiSecurityService {
  /** User or document text on its way to a model: bounded, no control characters, no credentials. */
  clean(text: string, max: number = AI_CONFIG.limits.maxInputChars): string {
    let out = String(text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F‪-‮⁦-⁩]/g, '');
    for (const [pattern, replacement] of SECRETS) out = out.replace(pattern, replacement);
    return out.slice(0, max).trim();
  }

  requireText(text: string, label = 'a description'): string {
    const out = this.clean(text);
    if (!out) throw new AiError('input', `Enter ${label}.`);
    return out;
  }

  looksLikeInjection(text: string): boolean {
    return INJECTION.test(text);
  }

  /** Retrieved text, tool results and files are data. The tags cannot be closed from inside. */
  untrusted(label: string, content: string): string {
    return `<data source="${label.replace(/[^\w .-]/g, '')}">\n${content.replace(/<(\/?)data/gi, '‹$1data')}\n</data>`;
  }

  /** A tool needs the right role and, when the context carries capabilities, the 'ai:use' capability. */
  canUseTool(tool: ToolDefinition, ctx: AiContext): boolean {
    if (!tool.roles.includes(ctx.role)) return false;
    return !ctx.capabilities || ctx.capabilities.includes('ai:use');
  }
}
