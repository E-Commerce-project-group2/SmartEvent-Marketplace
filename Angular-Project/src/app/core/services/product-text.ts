/**
 * Text of a product in the language of the page. The app has no language switch yet (multi-language is postponed), so the
 * language is the `lang` of the page: records that have an Arabic name or description show it on an Arabic page, and
 * everything else falls back to English. Pure functions, no Angular.
 */
export const isArabicPage = (): boolean => typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('ar');

/** The Arabic text when the page is Arabic and the record has one, otherwise the English text. */
export function pickText(english: string, arabic: string | null | undefined, arabicPage: boolean): string {
  return arabicPage && arabic && arabic.trim() ? arabic : english;
}
