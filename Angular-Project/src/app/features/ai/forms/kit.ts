import type { AiService } from '../../../core/ai/services/ai.service';
import type { AiCard } from '../../../core/ai/models/ai.models';
import type { Product } from '../../../core/ai/models/domain.models';
import type { Shape } from '../../../core/ai/utils/maths';
import { productCard } from '../../../core/ai/tools/registry';

export interface Field {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date' | 'time' | 'select' | 'checkbox' | 'files' | 'products' | 'event';
  options?: readonly string[];
  required?: boolean;
  value?: string | number | boolean;
  accept?: string;
  multiple?: boolean;
  hint?: string;
}

export type Block =
  | { kind: 'text'; title: string; text: string }
  | { kind: 'list'; title: string; items: string[]; tone?: 'warn' | 'ok' }
  | { kind: 'table'; title: string; head: string[]; rows: (string | number)[][] }
  | { kind: 'cards'; title: string; cards: AiCard[] }
  | { kind: 'images'; title: string; items: { url: string; label: string }[] }
  | { kind: 'layout'; title: string; width: number; length: number; shapes: Shape[] }
  | { kind: 'draft'; title: string; text: string } // editable by the user, then copied or downloaded
  /** A reviewed schedule the customer can save into one of their events (AIF-13). eventId is empty when no event was chosen. */
  | { kind: 'schedule'; title: string; eventId: string; items: { start: string; end: string; title: string; speaker: string; kind: string }[] }
  /** AIF-32: real products chosen to fit the budget; the customer removes lines and adds the rest to the cart in one click. */
  | {
      kind: 'cart'; title: string; budget: number | null; eventId: string;
      lines: { productId: string; name: string; category: string; priority: 'must' | 'nice'; mode: 'rent' | 'buy'; quantity: number; unitPrice: number; cost: number; deposit: number; startDate: string; endDate: string }[];
    };

export interface Values {
  text(key: string): string;
  num(key: string): number;
  bool(key: string): boolean;
  files(key: string): File[];
  ids(key: string): string[];
}

export interface Io {
  ai: AiService;
  signal: AbortSignal;
  status: (message: string) => void;
}

export interface FeatureForm {
  fields: Field[];
  button: string;
  note?: string;
  run(values: Values, io: Io): Promise<Block[]>;
}

export const NO_CATALOG = 'The product catalog is empty or not set up in the External API, so no real offers can be shown.';

export const text = (title: string, body: string): Block => ({ kind: 'text', title, text: body });
export const list = (title: string, items: string[], tone?: 'warn' | 'ok'): Block => ({ kind: 'list', title, items, ...(tone ? { tone } : {}) });
export const table = (title: string, head: string[], rows: (string | number)[][]): Block => ({ kind: 'table', title, head, rows });
export const cards = (title: string, products: Product[], note: (p: Product) => string = () => ''): Block =>
  products.length ? { kind: 'cards', title, cards: products.map((p) => productCard(p, note(p))) } : text(title, 'No matching products.');
