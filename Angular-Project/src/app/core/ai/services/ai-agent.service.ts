import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { AiMemoryService } from './ai-memory.service';
import { AiRagService } from './ai-rag.service';
import { AiSecurityService } from './ai-security.service';
import type { AiFeatureDef, AiRequest, AiResponse } from '../ai.models';

/** Reasoning + planning + function-calling loop (Qwen3.5:9b). */
@Injectable({ providedIn: 'root' })
export class AiAgentService {
  protected readonly gateway = inject(AiGatewayService);
  protected readonly memory = inject(AiMemoryService);
  protected readonly rag = inject(AiRagService);
  protected readonly security = inject(AiSecurityService);

  run(_feature: AiFeatureDef, _request: AiRequest): Promise<AiResponse> {
    throw new Error('AiAgentService.run: not implemented');
  }
}
