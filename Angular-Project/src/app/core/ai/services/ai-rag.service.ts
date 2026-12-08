import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import type { RagHit } from '../ai.models';

/** Semantic search (BGE-M3). Loads vectors from public/ai/embeddings and ranks in memory. */
@Injectable({ providedIn: 'root' })
export class AiRagService {
  protected readonly gateway = inject(AiGatewayService);

  load(): Promise<void> {
    throw new Error('AiRagService.load: not implemented');
  }
  search(_query: string, _topK?: number): Promise<RagHit[]> {
    throw new Error('AiRagService.search: not implemented');
  }
}
