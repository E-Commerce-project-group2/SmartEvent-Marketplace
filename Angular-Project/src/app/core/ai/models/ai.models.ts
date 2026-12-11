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
  minItems?: number;
  minLength?: number;
  maxLength?: number;
  description?: string;
}

/** A verified record shown next to an AI answer. Built from API data, never from model text. */
export interface AiCard {
  title: string;
  subtitle: string;
  image: string;
  link: string;
  /** Product cards only: lets a page offer "add to cart" and "add to my event". The platform checks every figure again before saving. */
  productId?: string;
  offer?: 'sale' | 'rent' | 'both';
  category?: string;
}

export interface ToolResult {
  data: unknown;
  /** For `write` tools only: true when the application service confirmed the change. Anything else is reported as not done. */
  confirmed?: boolean;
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
  /**
   * A consequential write (saves, books, pays, changes an account). It always needs confirmation, a fresh authorization
   * check right before it runs, and its result must carry `confirmed: true` from the application service.
   */
  write?: boolean;
  /** The tool also needs this capability from AuthorizationService.aiContext() (fails closed when capabilities are missing). */
  capability?: string;
  /** The tool acts for a company, so the account must belong to one. */
  requiresCompany?: boolean;
  /** Deterministic business rules checked after the schema and before anything runs. Return the problem, or null. */
  check?(args: Record<string, unknown>, ctx: AiContext): string | null;
  execute(args: Record<string, unknown>, ctx: AiContext, signal?: AbortSignal): Promise<ToolResult>;
}

export interface AgentReply {
  text: string;
  cards: AiCard[];
  imageUrl: string;
  navigate: string;
  toolsUsed: string[];
  /** Set when imageUrl is present: it is generated content, never a photo of real equipment or a venue. */
  imageLabel: string;
  /** Tools that ran but whose result was not confirmed as successful. */
  failedTools: string[];
  /** Money amounts in the answer that appear in no tool result and in nothing the user wrote. Empty when all are grounded. */
  unverifiedAmounts: number[];
}

export interface Health {
  ollama: boolean;
  models: Record<AiModelKey, string | null>; // installed name, null = missing
  comfy: boolean;
  checkpoint: boolean;
}

/** Live state of the engine: installed models, what is loaded in GPU memory, and the request queue. */
export interface AiStatus extends Health {
  loaded: string[];
  queued: number;
}

export const GENERATED_IMAGE_LABEL = 'AI-generated concept image. It is not a photo of real equipment or of the venue.';

export class AiError extends Error {
  constructor(
    readonly code: 'unavailable' | 'timeout' | 'cancelled' | 'invalid-output' | 'failed' | 'input',
    message: string,
  ) {
    super(message);
  }
}
