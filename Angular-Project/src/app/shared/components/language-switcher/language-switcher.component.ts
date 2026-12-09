import { Component, inject } from '@angular/core';
import { LANGUAGES } from '../../../core/i18n/i18n';
import type { Lang } from '../../../core/i18n/i18n';
import { LanguageService } from '../../../core/i18n/language.service';

/** Language and currency pickers (requirement #31). The currency list shows JOD only until an approved rate table is configured. */
@Component({
  selector: 'app-language-switcher',
  standalone: false,
  template: `
    <label class="switch">
      <span class="visually-hidden">{{ 'nav.language' | t }}</span>
      <select (change)="pickLanguage($any($event.target).value)" [attr.aria-label]="'nav.language' | t">
        <option *ngFor="let l of languages" [value]="l.code" [selected]="l.code === language.lang()">{{ l.label }}</option>
      </select>
    </label>
    <label class="switch" *ngIf="language.currencies().length > 1">
      <span class="visually-hidden">{{ 'nav.currency' | t }}</span>
      <select (change)="language.setCurrency($any($event.target).value)" [attr.aria-label]="'nav.currency' | t">
        <option *ngFor="let c of language.currencies()" [value]="c" [selected]="c === language.currency()">{{ c }}</option>
      </select>
    </label>
    <small *ngIf="language.currency() !== 'JOD' && language.rates() as r" class="rates-source">
      <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">{{ 'ui.rates-by' | t }} {{ r.source }}</a> · {{ r.asOf | date:'mediumDate' }}
    </small>
  `,
  styles: [':host{display:inline-flex;gap:.5rem;align-items:center} select{padding:.25rem .4rem;border-radius:6px} .visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}'],
})
export class LanguageSwitcherComponent {
  readonly language = inject(LanguageService);
  readonly languages = LANGUAGES;
  pickLanguage(code: string): void {
    this.language.set(code as Lang);
  }
}
