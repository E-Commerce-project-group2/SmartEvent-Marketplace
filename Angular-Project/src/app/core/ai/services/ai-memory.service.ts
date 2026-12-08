import { Injectable } from '@angular/core';
import type { ChatMessage } from '../ai.models';

/** Conversation memory per session (short window + summary). Stored per uid in the browser. */
@Injectable({ providedIn: 'root' })
export class AiMemoryService {
  history(_sessionId: string): ChatMessage[] {
    throw new Error('AiMemoryService.history: not implemented');
  }
  append(_sessionId: string, _message: ChatMessage): void {
    throw new Error('AiMemoryService.append: not implemented');
  }
  clear(_sessionId: string): void {
    throw new Error('AiMemoryService.clear: not implemented');
  }
}
