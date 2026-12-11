import { ALL_ROLES } from '../../auth/auth.models';
import type { UserRole } from '../../auth/auth.models';

/**
 * What the central AI engine offers to the rest of the team. Pages call `AiService` only; this list says which method to use,
 * which approved model answers, and what the caller must still do itself (data from the application services, confirmations).
 */
export interface AiCapability {
  id: string;
  /** Method on AiService (or on the service named before the dot). */
  method: string;
  /** The approved model behind it: Qwen3.5:9b, Qwen3-VL:4b-instruct, BGE-M3, SDXL 1.0 (ComfyUI), or none (plain code). */
  model: 'qwen3.5:9b' | 'qwen3-vl:4b-instruct' | 'bge-m3' | 'sdxl-1.0' | 'none';
  roles: readonly UserRole[];
  /** True when the call re-reads the account from the API (AuthorizationService.aiContext()) before it starts. */
  authorizedPerCall: boolean;
  summary: string;
  /** What the caller is responsible for. */
  callerMust: string;
}

export const AI_CAPABILITIES: readonly AiCapability[] = [
  { id: 'chat', method: 'chat(scope, text, { confirm, signal, onToken })', model: 'qwen3.5:9b', roles: ALL_ROLES, authorizedPerCall: true, summary: 'Assistant and support chat with allow-listed tools, knowledge search and per-account memory. Streams text through onToken.', callerMust: 'Provide confirm() that asks the user; show cards, sources and imageLabel.' },
  { id: 'structured', method: 'structured<T>({ system, user, schema })', model: 'qwen3.5:9b', roles: ALL_ROLES, authorizedPerCall: false, summary: 'JSON answer validated against a schema, one repair attempt, then an explicit error.', callerMust: 'Call authorized() first for anything tied to an account; compute prices and totals in code, not from this output.' },
  { id: 'vision-product', method: 'eyes.product(images, notes)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Listing draft from product photos, with observed facts and labelled estimates.', callerMust: 'Let the seller confirm every field; never fill price or stock from it.' },
  { id: 'vision-condition', method: 'eyes.condition(images, item)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Visible damage or wear in photos. Not an inspection or safety certification.', callerMust: 'Show the disclaimer; the owner confirms.' },
  { id: 'vision-venue', method: 'eyes.venue(images, goal)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Space type, furniture, lighting and ideas for a room. No dimensions, capacity or safety claims.', callerMust: 'Ask for real dimensions from the user.' },
  { id: 'vision-event', method: 'eyes.eventPlanning(images, description)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Setup ideas and equipment categories for an event from photos.', callerMust: 'Match categories to real products with the application services.' },
  { id: 'vision-search', method: 'eyes.searchQuery(image)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Search words for a photo of an item; pair with rag.rank() over catalog records.', callerMust: 'Only rank records the user is allowed to see.' },
  { id: 'vision-custom', method: 'vision<T>(task, images, schema)', model: 'qwen3-vl:4b-instruct', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Free-form structured image analysis. Images are validated; identity checks and safety certification are refused.', callerMust: 'Keep visible facts and estimates apart in your schema.' },
  { id: 'rank', method: 'rag.rank(query, items, textOf)', model: 'bge-m3', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Semantic ranking of records you pass in. It only orders what it is given.', callerMust: 'Filter the records to what the user may see before ranking.' },
  { id: 'knowledge', method: 'rag.search(query, topK, signal, role)', model: 'bge-m3', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Grounded search of public/ai/knowledge with source names. Empty when nothing matches.', callerMust: 'Say "not found" when it is empty; do not fill the gap.' },
  { id: 'image', method: 'generate({ workflow, prompt, image, signal, onStatus })', model: 'sdxl-1.0', roles: ALL_ROLES, authorizedPerCall: true, summary: 'ComfyUI text-to-image, image-to-image, venue-redesign, product-enhance, product-cutout (background removal, BiRefNet). The result carries generated: true and a label.', callerMust: 'Show the label; call releaseImage() when done. Never present it as real equipment or a real venue.' },
  { id: 'picture', method: 'picture(description, options)', model: 'sdxl-1.0', roles: ALL_ROLES, authorizedPerCall: true, summary: 'Any-language description turned into an English prompt and an image.', callerMust: 'Same as image.' },
  { id: 'weather', method: 'weather(place, date)', model: 'none', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Public forecast for a Jordanian governorate, or null.', callerMust: 'Handle null.' },
  { id: 'memory', method: 'history / forget / rememberTask / recallTask', model: 'none', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Per account and company, this tab only, scrubbed of secrets, cleared on sign-out or account change.', callerMust: 'Never store secrets or other people\'s records in a task note.' },
  { id: 'status', method: 'status() / health()', model: 'none', roles: ALL_ROLES, authorizedPerCall: false, summary: 'Which models are installed and loaded, ComfyUI state, queue length.', callerMust: 'Keep normal pages working when AI is unavailable.' },
];
