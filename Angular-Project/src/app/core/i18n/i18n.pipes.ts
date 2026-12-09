import { Pipe, inject } from '@angular/core';
import type { PipeTransform } from '@angular/core';
import { formatMoney } from './currency';
import { translateText } from './i18n';
import { LanguageService } from './language.service';

/** {{ 'nav.products' | t }}. Impure on purpose: it re-renders when the language signal changes. */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(key: string): string {
    return this.language.t(key);
  }
}

/** {{ 12.5 | money }}: an amount in JOD shown in the chosen currency (see core/i18n/currency.ts). The JOD amount stays the contractual one. */
@Pipe({ name: 'money', standalone: true, pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(amountJod: number | null | undefined): string {
    if (amountJod === null || amountJod === undefined) return '';
    return formatMoney(Number(amountJod), this.language.currency(), this.language.rates(), this.language.locale()).text;
  }
}

/**
 * {{ error | tr }}: an English message produced in TypeScript (error, toast, validation, status code), shown in the chosen language.
 * Text that is not in the dictionaries (user content, names, server answers) is shown unchanged.
 */
@Pipe({ name: 'tr', standalone: true, pure: false })
export class TranslateTextPipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(text: string | number | null | undefined): string {
    this.language.dictionaryVersion();
    return typeof text === 'number' ? String(text) : translateText(this.language.lang(), text);
  }
}

/** {{ category | localName }}: a record's Arabic name (nameAr) in Arabic when it has one, otherwise its name. Data is never changed. */
@Pipe({ name: 'localName', standalone: true, pure: false })
export class LocalNamePipe implements PipeTransform {
  private readonly language = inject(LanguageService);
  transform(record: { name?: string | null; nameAr?: string | null } | null | undefined): string {
    if (!record) return '';
    const ar = typeof record.nameAr === 'string' ? record.nameAr.trim() : '';
    return this.language.lang() === 'ar' && ar ? ar : record.name ?? '';
  }
}

