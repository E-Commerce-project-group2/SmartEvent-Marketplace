import type { UserRole } from '../auth/auth.models';

export type AiModelKey = 'agent' | 'vision' | 'embedding' | 'image';
export type AiFeatureKind = 'ai' | 'app'; // 'app' = normal Angular feature listed in the same registry
export type AiFeatureStatus = 'planned' | 'in-progress' | 'done';

export interface AiContext { userId: string | null; role: UserRole | null; locale: 'ar' | 'en' }

export interface ToolCall { name: string; arguments: Record<string, unknown> }
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[]; // base64, vision only
  toolCalls?: ToolCall[];
  toolName?: string;
}

export interface JsonSchema { type: 'object'; properties: Record<string, unknown>; required?: string[] }

/** A function the model may call. Tools only read through repositories and return SMALL results. */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JsonSchema;
  roles: UserRole[];
  needsConfirm: boolean;
  execute(args: Record<string, unknown>, ctx: AiContext): Promise<unknown>;
}

export interface AiFeatureDef {
  id: string;
  title: string;
  kind: AiFeatureKind;
  model: AiModelKey | null; // null for kind 'app'
  roles: UserRole[];
  tools?: string[]; // tool names (default: none)
  prompt?: string; // key inside the domain prompts (default: id)
  needsConfirm?: boolean; // default false
  status?: AiFeatureStatus; // default 'planned'
}

/** One file per domain in ./domains: its features + tools + prompts together. */
export interface AiDomain {
  id: string;
  features: AiFeatureDef[];
  tools: ToolDefinition[];
  prompts: Record<string, string>;
}

export interface AiAction {
  type: 'open-product' | 'add-to-cart' | 'add-to-requirements' | 'submit-booking' | 'navigate';
  payload: Record<string, unknown>;
  needsConfirm: boolean;
}
export interface AiRequest { featureId: string; input: string; images?: string[]; context: AiContext }
export interface AiResponse { text: string; data?: unknown; actions?: AiAction[] }

export interface RagChunk { id: string; source: string; text: string; vector?: number[] }
export interface RagHit { chunk: RagChunk; score: number }
export interface MemoryEntry { sessionId: string; message: ChatMessage; at: number }
export interface ValidationResult { ok: boolean; errors: string[] }
export interface ImageJob { id: string; status: 'queued' | 'running' | 'done' | 'failed'; progress: number; resultUrl?: string }
