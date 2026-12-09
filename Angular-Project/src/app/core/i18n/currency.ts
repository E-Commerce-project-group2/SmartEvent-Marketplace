/**
 * Requirement #31: currencies. JOD is the contractual currency: prices are stored and charged in JOD and that amount is never changed.
 * Other currencies are DISPLAY conversions from an exchange-rate table that must come from an approved source. No rate is ever made up:
 * without a valid table only JOD is offered.
 */
export const BASE_CURRENCY = 'JOD';
export const CURRENCY_STORAGE_KEY = 'se.currency.v1';

export interface ExchangeRates {
  base: 'JOD';
  /** ISO date or time the rates were published. */
  asOf: string;
  /** Name of the approved source (shown to the user). */
  source: string;
  /** 1 JOD = rates[code] units of that currency. */
  rates: Record<string, number>;
}

export function parseExchangeRates(value: unknown): ExchangeRates | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v['base'] !== BASE_CURRENCY || typeof v['asOf'] !== 'string' || !v['asOf'] || typeof v['source'] !== 'string' || !v['source']) return null;
  if (!v['rates'] || typeof v['rates'] !== 'object') return null;
  const rates: Record<string, number> = {};
  for (const [code, rate] of Object.entries(v['rates'] as Record<string, unknown>)) {
    if (/^[A-Z]{3}$/.test(code) && code !== BASE_CURRENCY && typeof rate === 'number' && Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }
  return Object.keys(rates).length ? { base: BASE_CURRENCY, asOf: v['asOf'], source: v['source'], rates } : null;
}

/** C46: currencies offered from the approved source (open.er-api.com, approved by Tariq on 2026-12-09). Display only. */
export const DISPLAY_CURRENCIES = ['USD', 'EUR', 'GBP', 'SAR', 'AED', 'KWD', 'QAR', 'EGP'] as const;
export const OPEN_ER_API_SOURCE = 'ExchangeRate-API (open.er-api.com)';
export const OPEN_ER_API_ATTRIBUTION = 'https://www.exchangerate-api.com';

/**
 * Reads the response of https://open.er-api.com/v6/latest/JOD. Only a successful response with base JOD and a publish time is
 * accepted; the time is the provider's own `time_last_update_unix`, never the time the browser fetched it.
 */
export function parseOpenErApi(value: unknown): ExchangeRates | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v['result'] !== 'success' || v['base_code'] !== BASE_CURRENCY) return null;
  const unix = v['time_last_update_unix'];
  if (typeof unix !== 'number' || !Number.isFinite(unix) || unix <= 0) return null;
  const all = (v['rates'] && typeof v['rates'] === 'object' ? v['rates'] : {}) as Record<string, unknown>;
  const rates: Record<string, unknown> = {};
  for (const code of DISPLAY_CURRENCIES) if (code in all) rates[code] = all[code];
  return parseExchangeRates({ base: BASE_CURRENCY, asOf: new Date(unix * 1000).toISOString(), source: OPEN_ER_API_SOURCE, rates });
}

/** Either the platform's own table shape or the open.er-api.com response. */
export const parseAnyRates = (value: unknown): ExchangeRates | null => parseExchangeRates(value) ?? parseOpenErApi(value);

/** Default: a table older than 48 hours is not used (configurable as environment.exchangeRates.maxAgeHours). */
export const DEFAULT_MAX_RATE_AGE_HOURS = 48;

/** A table published in the future or older than the allowed age is stale: it is not used for display at all. */
export function isStale(table: ExchangeRates, nowMs: number, maxAgeHours = DEFAULT_MAX_RATE_AGE_HOURS): boolean {
  const at = Date.parse(table.asOf);
  return !Number.isFinite(at) || at > nowMs + 5 * 60_000 || nowMs - at > maxAgeHours * 3_600_000;
}

/** Currencies the user may pick: JOD always, the others only with a valid table. */
export const availableCurrencies = (rates: ExchangeRates | null): string[] => [BASE_CURRENCY, ...(rates ? Object.keys(rates.rates).sort() : [])];

/** Deterministic: the same amount, table and currency always give the same number (rounded to 3 decimals for JOD, 2 for the others). */
export function convertFromJod(amountJod: number, to: string, rates: ExchangeRates | null): number | null {
  if (!Number.isFinite(amountJod)) return null;
  if (to === BASE_CURRENCY) return amountJod;
  const rate = rates?.rates[to];
  if (!rate) return null;
  return Math.round(amountJod * rate * 100) / 100;
}

export interface MoneyView {
  /** What to show. */
  text: string;
  /** Always the original JOD amount, for the contract. */
  original: string;
  converted: boolean;
}

export function formatMoney(amountJod: number, currency: string, rates: ExchangeRates | null, locale: string): MoneyView {
  const fmt = (n: number, code: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: code, minimumFractionDigits: code === BASE_CURRENCY ? 3 : 2, maximumFractionDigits: code === BASE_CURRENCY ? 3 : 2 }).format(n);
  const original = fmt(amountJod, BASE_CURRENCY);
  const converted = convertFromJod(amountJod, currency, rates);
  if (currency === BASE_CURRENCY || converted === null) return { text: original, original, converted: false };
  // the contractual JOD amount always stays visible; the conversion is only an approximation next to it
  return { text: `${original} (≈ ${fmt(converted, currency)})`, original, converted: true };
}
