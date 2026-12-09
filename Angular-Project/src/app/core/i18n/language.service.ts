import { Injectable, computed, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { BASE_CURRENCY, CURRENCY_STORAGE_KEY, availableCurrencies, isStale, parseAnyRates } from './currency';
import type { ExchangeRates } from './currency';
import { DEFAULT_LANG, LANG_STORAGE_KEY, directionOf, isLang, loadDictionaries, translate } from './i18n';
import type { Lang } from './i18n';

const read = (key: string): string | null => {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // private mode: the choice then lasts until the page closes
  }
};

/** The chosen language and currency. Persistent in this browser; applied to <html lang dir>. */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  readonly lang = signal<Lang>(isLang(read(LANG_STORAGE_KEY)) ? (read(LANG_STORAGE_KEY) as Lang) : DEFAULT_LANG);
  readonly dir = computed(() => directionOf(this.lang()));
  readonly locale = computed(() => (this.lang() === 'ar' ? 'ar-JO' : 'en-JO'));
  /** null until an approved table is configured and loaded. */
  readonly rates = signal<ExchangeRates | null>(null);
  readonly currency = signal<string>(read(CURRENCY_STORAGE_KEY) ?? BASE_CURRENCY);
  readonly currencies = computed(() => availableCurrencies(this.rates()));

  /** Bumped when a dictionary finishes loading, so the translate pipes render again. */
  readonly dictionaryVersion = signal(0);

  constructor() {
    this.apply();
    void this.loadRates();
  }

  set(lang: Lang): void {
    if (!isLang(lang)) return;
    this.lang.set(lang);
    write(LANG_STORAGE_KEY, lang);
    this.apply();
    void this.ensureDictionaries();
  }

  /** Loads the dictionaries the current language needs (used by the app initializer and on a language switch). */
  async ensureDictionaries(): Promise<void> {
    try {
      await loadDictionaries(this.lang());
    } finally {
      this.dictionaryVersion.update((v) => v + 1);
    }
  }

  setCurrency(code: string): void {
    if (!this.currencies().includes(code)) return; // a currency without a rate is refused, never guessed
    this.currency.set(code);
    write(CURRENCY_STORAGE_KEY, code);
  }

  t(key: string): string {
    this.dictionaryVersion();
    return translate(this.lang(), key);
  }

  private apply(): void {
    const root = globalThis.document?.documentElement;
    if (!root) return;
    root.lang = this.lang();
    root.dir = this.dir();
  }

  /** Reads the rate table from `environment.exchangeRates.url` when the team has approved a source. A bad or missing table leaves JOD only. */
  private async loadRates(): Promise<void> {
    const config = (environment as { exchangeRates?: { url?: string; maxAgeHours?: number } }).exchangeRates;
    const url = config?.url;
    if (!url) return;
    try {
      // cached for 6 hours in this browser (the provider publishes once a day); the publish date still decides staleness
      const cacheKey = 'se.rates.v1';
      let parsed: ExchangeRates | null = null;
      try {
        const cached = JSON.parse(globalThis.localStorage?.getItem(cacheKey) ?? 'null') as { at: number; url: string; table: unknown } | null;
        if (cached && cached.url === url && Date.now() - cached.at < 6 * 3_600_000) parsed = parseAnyRates(cached.table);
      } catch { /* a broken cache is ignored */ }
      if (!parsed) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        parsed = parseAnyRates(await response.json());
        try { if (parsed) globalThis.localStorage?.setItem(cacheKey, JSON.stringify({ at: Date.now(), url, table: parsed })); } catch { /* storage full or blocked */ }
      }
      // a stale table is not used: showing an old conversion as current would mislead
      const table = parsed && !isStale(parsed, Date.now(), config?.maxAgeHours) ? parsed : null;
      this.rates.set(table);
      if (!table || !this.currencies().includes(this.currency())) this.currency.set(BASE_CURRENCY);
    } catch {
      this.rates.set(null);
      this.currency.set(BASE_CURRENCY);
    }
  }
}
