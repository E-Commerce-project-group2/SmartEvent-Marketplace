import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AI_CONFIG } from '../ai.config';
import type { AiModelKey, ChatMessage, ImageJob, JsonSchema } from '../ai.models';

/** ONLY place that talks to Ollama and ComfyUI. Everything else goes through here. */
@Injectable({ providedIn: 'root' })
export class AiGatewayService {
  protected readonly http = inject(HttpClient);
  protected readonly config = AI_CONFIG;

  chat(_model: Exclude<AiModelKey, 'embedding' | 'image'>, _messages: ChatMessage[], _opts?: { tools?: unknown[]; format?: JsonSchema }): Promise<ChatMessage> {
    throw new Error('AiGatewayService.chat: not implemented');
  }
  embed(_texts: string[]): Promise<number[][]> {
    throw new Error('AiGatewayService.embed: not implemented');
  }
  queueImage(_workflow: string, _params: Record<string, unknown>): Promise<ImageJob> {
    throw new Error('AiGatewayService.queueImage: not implemented');
  }
  imageStatus(_jobId: string): Promise<ImageJob> {
    throw new Error('AiGatewayService.imageStatus: not implemented');
  }
}
