import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import type { ImageJob } from '../ai.models';

/** Text-to-image and image-to-image through ComfyUI workflows (SDXL 1.0). */
@Injectable({ providedIn: 'root' })
export class AiImageGenerationService {
  protected readonly gateway = inject(AiGatewayService);

  generate(_prompt: string): Promise<ImageJob> {
    throw new Error('AiImageGenerationService.generate: not implemented');
  }
  edit(_imageBase64: string, _prompt: string): Promise<ImageJob> {
    throw new Error('AiImageGenerationService.edit: not implemented');
  }
}
