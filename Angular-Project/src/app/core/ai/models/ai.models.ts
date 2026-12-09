import type { UserRole } from '../../auth/auth.models';

export type AiModelKey = 'agent' | 'vision' | 'embedding';

export interface AiContext {
  userId: string;
  role: UserRole;
  companyId: string | null;
  /**
   * What this account may do, from AuthorizationService.aiContext() (admin powers already removed). When present, a
   * tool is offered only if 'ai:use' is in it. No uid, token, password or biometric data is ever in here.
   */
  capabilities?: readonly string[];
  serviceCategorySlug?: string | null;
}

export interface ToolCall {
  function: { name: string; arguments: Record<string, unknown> };
}
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[]; // base64
  tool_calls?: ToolCall[];
  tool_name?: string;
}

/** The subset of JSON Schema that the validator and Ollama both understand. */
export interface Schema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  description?: string;
}

/** A verified record shown next to an AI answer. Built from API data, never from model text. */
export interface AiCard {
  title: string;
  subtitle: string;
  image: string;
  link: string;
}

export interface ToolResult {
  data: unknown;
  cards?: AiCard[];
  navigate?: string;
  imageUrl?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Schema;
  roles: readonly UserRole[];
  needsConfirm: boolean;
  /** Set when the platform cannot do this yet; the tool then only reports why. */
  unavailable?: string;
  execute(args: Record<string, unknown>, ctx: AiContext, signal?: AbortSignal): Promise<ToolResult>;
}

export interface AgentReply {
  text: string;
  cards: AiCard[];
  imageUrl: string;
  navigate: string;
  toolsUsed: string[];
}

export interface Health {
  ollama: boolean;
  models: Record<AiModelKey, string | null>; // installed name, null = missing
  comfy: boolean;
  checkpoint: boolean;
}

export class AiError extends Error {
  constructor(
    readonly code: 'unavailable' | 'timeout' | 'cancelled' | 'invalid-output' | 'failed' | 'input',
    message: string,
  ) {
    super(message);
  }
}
