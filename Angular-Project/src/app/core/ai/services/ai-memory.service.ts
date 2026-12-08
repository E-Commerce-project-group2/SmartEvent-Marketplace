import { Injectable } from '@angular/core';
import { AI_CONFIG } from '../config/ai.config';
import type { ChatMessage } from '../models/ai.models';

const PREFIX = 'se.ai.chat.';

/** Short conversation window per user and scope, kept only for this browser tab. */
@Injectable({ providedIn: 'root' })
export class AiMemoryService {
  history(userId: string, scope: string): ChatMessage[] {
    try {
      const rows: unknown = JSON.parse(sessionStorage.getItem(`${PREFIX}${userId}.${scope}`) ?? '[]');
      return Array.isArray(rows) ? (rows as ChatMessage[]) : [];
    } catch {
      return [];
    }
  }

  append(userId: string, scope: string, ...messages: ChatMessage[]): void {
    const kept = [...this.history(userId, scope), ...messages.map(({ role, content }) => ({ role, content }))].slice(-AI_CONFIG.limits.maxHistory);
    sessionStorage.setItem(`${PREFIX}${userId}.${scope}`, JSON.stringify(kept));
  }

  clear(userId: string, scope: string): void {
    sessionStorage.removeItem(`${PREFIX}${userId}.${scope}`);
  }

  /** Drops other accounts' conversations, so one user never sees another's. */
  keepOnly(userId: string): void {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX) && !key.startsWith(`${PREFIX}${userId}.`)) sessionStorage.removeItem(key);
    }
  }
}
