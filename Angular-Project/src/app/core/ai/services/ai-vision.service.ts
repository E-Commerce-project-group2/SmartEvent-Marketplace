import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import type { AiFeatureDef, AiRequest, AiResponse } from '../ai.models';

/** Image analysis: rooms, equipment condition, product identification (Qwen3-VL). */
@Injectable({ providedIn: 'root' })
export class AiVisionService {
  protected readonly gateway = inject(AiGatewayService);

  analyze(_feature: AiFeatureDef, _request: AiRequest): Promise<AiResponse> {
    throw new Error('AiVisionService.analyze: not implemented');
  }
}
