import { Injectable } from '@angular/core';
import { AI_CONFIG } from '../config/ai.config';
import type { ChatMessage } from '../models/ai.models';

const PREFIX = 'se.ai.chat.';

// Same patterns as AiSecurityService.clean(): what is stored is scrubbed again, whoever produced it.
const SECRETS: [RegExp, string][] = [
  [/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, '[token removed]'],
  [/\b(AIza[\w-]{30,}|sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,})/g, '[key removed]'],
  [/(password|passwd|كلمة السر|كلمة المرور)\s*[:=]\s*\S+/gi, '$1: [removed]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[number removed]'],
];
const scrub = (text: string) => SECRETS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), String(text ?? '')).slice(0, AI_CONFIG.limits.memoryMaxMessageChars);

/**
 * Short conversation window and small task notes, per account AND company, kept only in this browser tab (sessionStorage).
 * Only role and text are stored: no tool results, images, tokens, passwords or biometric data. Another account's or company's
 * entries are never read, and are deleted as soon as the account or company changes or the user signs out.
 */
@Injectable({ providedIn: 'root' })
export class AiMemoryService {
  private key(userId: string, scope: string, companyId: string | null | undefined): string {
    return `${PREFIX}${userId}.${companyId || '-'}.${scope}`;
  }

  private read(key: string): unknown[] {
    try {
      const rows: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  history(userId: string, scope: string, companyId?: string | null): ChatMessage[] {
    return this.read(this.key(userId, scope, companyId)).filter(
      (m): m is ChatMessage => !!m && typeof m === 'object' && ['user', 'assistant'].includes((m as ChatMessage).role) && typeof (m as ChatMessage).content === 'string',
    );
  }

  append(userId: string, scope: string, ...messages: ChatMessage[]): void {
    this.appendIn(userId, null, scope, messages);
  }

  appendIn(userId: string, companyId: string | null | undefined, scope: string, messages: ChatMessage[]): void {
    let kept = [...this.history(userId, scope, companyId), ...messages.map(({ role, content }) => ({ role, content: scrub(content) }))].slice(-AI_CONFIG.limits.maxHistory);
    while (kept.length > 1 && kept.reduce((n, m) => n + m.content.length, 0) > AI_CONFIG.limits.memoryMaxTotalChars) kept = kept.slice(1);
    this.write(this.key(userId, scope, companyId), kept);
  }

  clear(userId: string, scope: string, companyId?: string | null): void {
    sessionStorage.removeItem(this.key(userId, scope, companyId));
  }

  /** A small note about the task in progress (for example the event being planned). Plain text only, scrubbed and bounded. */
  setTask(userId: string, name: string, note: string, companyId?: string | null): void {
    this.write(this.key(userId, `task.${name.replace(/[^\w-]/g, '')}`, companyId), [{ role: 'user', content: scrub(note) }]);
  }

  task(userId: string, name: string, companyId?: string | null): string {
    return String((this.read(this.key(userId, `task.${name.replace(/[^\w-]/g, '')}`, companyId))[0] as ChatMessage | undefined)?.content ?? '');
  }

  /** Drops everything except this account in this company, so one user (or company context) never sees another's. */
  keepOnly(userId: string, companyId?: string | null): void {
    const own = userId ? (companyId === undefined ? `${PREFIX}${userId}.` : `${PREFIX}${userId}.${companyId || '-'}.`) : null;
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX) && (!own || !key.startsWith(own))) sessionStorage.removeItem(key);
    }
  }

  private write(key: string, rows: unknown[]): void {
    try {
      sessionStorage.setItem(key, JSON.stringify(rows));
    } catch {
      // storage full or blocked: the assistant keeps working, it just has no memory of this turn
    }
  }
}
