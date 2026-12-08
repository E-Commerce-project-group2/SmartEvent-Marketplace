import type { Schema } from '../models/ai.models';

/** Runtime check of model output and tool arguments. Returns the list of problems (empty = valid). */
export function validate(value: unknown, schema: Schema, path = '$'): string[] {
  const wrong = (what: string) => [`${path}: ${what}`];
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return wrong('expected an object');
      const record = value as Record<string, unknown>;
      const empty = (v: unknown) => v === undefined || v === null || v === '';
      const errors = (schema.required ?? []).filter((k) => empty(record[k])).map((k) => `${path}.${k}: missing`);
      for (const [key, child] of Object.entries(schema.properties ?? {})) {
        if (!empty(record[key])) errors.push(...validate(record[key], child, `${path}.${key}`));
      }
      return errors;
    }
    case 'array':
      if (!Array.isArray(value)) return wrong('expected a list');
      if (schema.maxItems && value.length > schema.maxItems) return wrong(`more than ${schema.maxItems} items`);
      return value.flatMap((v, i) => (schema.items ? validate(v, schema.items, `${path}[${i}]`) : []));
    case 'string':
      if (typeof value !== 'string') return wrong('expected text');
      return schema.enum && !schema.enum.includes(value) ? wrong(`expected one of ${schema.enum.join(', ')}`) : [];
    case 'boolean':
      return typeof value === 'boolean' ? [] : wrong('expected true or false');
    default: {
      if (typeof value !== 'number' || !Number.isFinite(value)) return wrong('expected a number');
      if (schema.type === 'integer' && !Number.isInteger(value)) return wrong('expected a whole number');
      if (schema.minimum !== undefined && value < schema.minimum) return wrong(`below ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) return wrong(`above ${schema.maximum}`);
      return [];
    }
  }
}

/** Models sometimes wrap JSON in a code fence or a sentence: take the outermost object. */
export function parseJson(text: string): unknown {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to <= from) return undefined;
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return undefined;
  }
}

// short builders keep feature schemas readable
export const str = (description?: string): Schema => ({ type: 'string', ...(description ? { description } : {}) });
export const num = (minimum = 0, maximum = 1_000_000): Schema => ({ type: 'number', minimum, maximum });
export const int = (minimum = 0, maximum = 100_000): Schema => ({ type: 'integer', minimum, maximum });
export const oneOf = (values: readonly string[]): Schema => ({ type: 'string', enum: values });
export const arr = (items: Schema, maxItems = 20): Schema => ({ type: 'array', items, maxItems });
export const obj = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({ type: 'object', properties, required });
