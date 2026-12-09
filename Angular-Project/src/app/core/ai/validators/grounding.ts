/** Deterministic check that money amounts in a model answer come from verified data, never from the model's imagination. */

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const latin = (text: string) => text.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',');

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*(?:JOD|JD|دينار|د\.أ)|(?:JOD|JD)\s*(\d[\d,]*(?:\.\d+)?)/gi;

const toNumber = (raw: string) => Number(raw.replace(/,/g, ''));
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Every number that appears in the given texts (tool results, what the user typed, system facts). */
export function numbersIn(...texts: string[]): Set<number> {
  const found = new Set<number>();
  for (const text of texts) for (const m of latin(text).matchAll(NUMBER)) if (Number.isFinite(toNumber(m[0]))) found.add(round(toNumber(m[0])));
  return found;
}

/** Amounts with a currency in `answer` that are not in `known`. */
export function unverifiedAmounts(answer: string, known: Set<number>): number[] {
  const bad = new Set<number>();
  for (const m of latin(answer).matchAll(AMOUNT)) {
    const value = round(toNumber(m[1] ?? m[2] ?? ''));
    if (Number.isFinite(value) && !known.has(value)) bad.add(value);
  }
  return [...bad];
}
