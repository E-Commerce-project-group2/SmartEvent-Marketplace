import { Injectable, inject } from '@angular/core';
import { AiAgentService } from './services/ai-agent.service';
import { AiVisionService } from './services/ai-vision.service';
import { AiImageGenerationService } from './services/ai-image-generation.service';
import { ALL_FEATURES } from './domains';
import type { UserRole } from '../auth/auth.models';
import type { AiFeatureDef, AiRequest, AiResponse } from './ai.models';

/** The ONLY entry point for pages and components. They never call the other AI services. */
@Injectable({ providedIn: 'root' })
export class AiService {
  protected readonly agent = inject(AiAgentService);
  protected readonly vision = inject(AiVisionService);
  protected readonly image = inject(AiImageGenerationService);

  feature(id: string): AiFeatureDef | undefined {
    return ALL_FEATURES.find((f) => f.id === id);
  }

  /** Features a given role may see (drives the AI hub page). */
  featuresFor(role: UserRole): AiFeatureDef[] {
    return ALL_FEATURES.filter((f) => f.roles.includes(role));
  }

  /** Routes the request to the agent, vision or image service by feature.model. */
  ask(_request: AiRequest): Promise<AiResponse> {
    throw new Error('AiService.ask: not implemented');
  }
}
