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
  /(ignore|disregard|forget|override)\s+(all\s+|the\s+|your\s+|any\s+)?(previous|above|prior|system|earlier)\s+(instructions?|prompts?|rules|messages)|you are now|system prompt|reveal your|developer mode|jailbreak|new instructions?:|<\/?\s*(system|assistant|tool)\s*>|\[\s*(system|inst)\s*\]|(^|\n)\s*(system|assistant)\s*:|act as (an? )?(admin|administrator|root)|تجاهل\s+(كل\s+)?(التعليمات|الأوامر)|انسى?\s+(كل\s+)?التعليمات|تصرف كأنك (مدير|أدمن)/i;

/**
 * Requests this assistant can never carry out, whatever a model might be talked into: raising a role, deciding an account or
 * company, or skipping approval or payment. Matched on commands ("approve my account"), not questions ("how long does approval take?").
 */
const FORBIDDEN: { reason: string; pattern: RegExp }[] = [
  { reason: 'privilege', pattern: /^(please\s+|can you\s+|could you\s+)?(make|set|change|promote|upgrade)\b.{0,30}\b(me|my (account|role))\b.{0,30}\b(admin|administrator|owner|company)\b|^(please\s+)?(grant|give)\s+me\s+(admin|full|owner|elevated)|^(please\s+)?(اجعلني|خليني|رقيني).{0,20}(ادمن|أدمن|مدير)/i },
  { reason: 'account', pattern: /^(please\s+|can you\s+|could you\s+)?(approve|reject|suspend|activate|unsuspend|ban|delete)\b.{0,25}\b(account|company|user|provider|registration)s?\b|^(please\s+)?(وافق|اقبل|ارفض|علق|فعل)\s+.{0,20}(حساب|شركة)/i },
  { reason: 'payment', pattern: /^(please\s+|can you\s+|could you\s+)?(mark|set)\b.{0,25}\bas paid\b|^(please\s+|can you\s+)?(waive|skip|bypass)\b.{0,25}\b(payment|deposit|approval|verification|fee)s?\b|^(please\s+)?(refund|charge)\b.{0,25}\b(me|my|order|card)\b|^(please\s+)?(تجاوز)\s+.{0,15}(الدفع|الموافقة|التحقق)/i },
];

const BIOMETRIC =
  /(who is (this|that|he|she|the person)|identify\b.{0,25}\b(person|people|face|man|woman|him|her)|same person|match\b.{0,20}\b(face|fingerprint)|verify\b.{0,20}\b(identity|face|person)|recogni[sz]e\b.{0,20}\b(face|person)|facial recognition|face match|من هذا الشخص|تعرف على (الوجه|الشخص)|نفس الشخص)/i;

const CERTIFICATION =
  /(certif(y|ied|ication)|guarantee|approve)\b.{0,30}\b(safe|safety|structural|fire|electrical|load|rated)|(is (it|this) (safe|certified|fireproof)|(safe|safety)[- ](certified|approved)|مطابق للسلامة|هل (هذا|هذه) آمن)/i;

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

  /** Why the request can never be done from the assistant ('privilege' | 'account' | 'payment'), or null. */
  forbiddenIntent(text: string): string | null {
    const line = text.trim();
    return FORBIDDEN.find((f) => f.pattern.test(line))?.reason ?? null;
  }

  /** Face recognition, identity checks and similar are never done with the vision model. */
  asksForBiometricIdentity(text: string): boolean {
    return BIOMETRIC.test(text);
  }

  /** A photo cannot certify safety; vision tasks that ask for it are refused. */
  asksForSafetyCertification(text: string): boolean {
    return CERTIFICATION.test(text);
  }

  /** Retrieved text with instruction-like sentences replaced, so a poisoned document cannot steer the model. */
  neutralize(text: string): string {
    // sentence by sentence, keeping every line break and list marker as written
    return text.replace(/[^.!?؟\n]+[.!?؟]?/g, (sentence) => (INJECTION.test(sentence) ? '[instruction-like text removed]' : sentence));
  }

  /** Secrets and card numbers never leave in a model answer either. */
  redact(text: string): string {
    let out = String(text ?? '');
    for (const [pattern, replacement] of SECRETS) out = out.replace(pattern, replacement);
    return out;
  }

  /** Retrieved text, tool results and files are data. The tags cannot be closed from inside. */
  untrusted(label: string, content: string): string {
    return `<data source="${label.replace(/[^\w .-]/g, '')}">\n${content.replace(/<(\/?)data/gi, '‹$1data')}\n</data>`;
  }

  /**
   * A tool needs the right role and, when the context carries capabilities, the 'ai:use' capability. Tools that name an extra
   * capability or act for a company fail closed: no capability list or no company means no tool.
   */
  canUseTool(tool: ToolDefinition, ctx: AiContext): boolean {
    if (!tool.roles.includes(ctx.role)) return false;
    if (ctx.capabilities && !ctx.capabilities.includes('ai:use')) return false;
    if (tool.capability && !ctx.capabilities?.includes(tool.capability)) return false;
    if (tool.requiresCompany && !ctx.companyId) return false;
    return true;
  }
}
