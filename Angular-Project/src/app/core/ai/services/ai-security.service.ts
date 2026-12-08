import { Injectable } from '@angular/core';
import type { AiAction, AiContext, AiResponse, ToolDefinition, ValidationResult } from '../ai.models';

/** Guardrails: input/output validation, prompt-injection defense, tool permissions, confirmations.
 *  Client-side only: real enforcement must also exist in the External API. */
@Injectable({ providedIn: 'root' })
export class AiSecurityService {
  validateInput(_text: string): ValidationResult {
    throw new Error('AiSecurityService.validateInput: not implemented');
  }
  validateOutput(_response: AiResponse): ValidationResult {
    throw new Error('AiSecurityService.validateOutput: not implemented');
  }
  canUseTool(tool: ToolDefinition, ctx: AiContext): boolean {
    return ctx.role !== null && tool.roles.includes(ctx.role);
  }
  requiresConfirmation(action: AiAction): boolean {
    return action.needsConfirm;
  }
}
