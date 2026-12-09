import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { BUSINESS_TYPE_LABELS } from '../../../core/data/user-company.models';
import type { CompanyRecord } from '../../../core/data/user-company.models';
import { COMPANY_TYPE_LABELS, activityLabel, companyKind } from '../../../core/data/company-directory';

/** Card used by Companies Listing (COMP-04) and Advanced Search (SRCH-03). */
@Component({
  selector: 'app-company-card',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, RouterModule],
  template: `
    <a class="card" [routerLink]="['/companies', company.slug]">
      <div class="cover" [style.background-image]="company.cover ? 'url(' + company.cover + ')' : null"></div>
      <div class="body">
        <img *ngIf="company.logo; else noLogo" class="logo" [src]="company.logo" alt="" />
        <ng-template #noLogo><span class="logo letter">{{ company.name.charAt(0) }}</span></ng-template>
        <h3>{{ company.name }}</h3>
        <p class="tag text-muted" *ngIf="company.tagline">{{ company.tagline }}</p>
        <div class="types">
          <span class="badge kind">{{ kindLabel }}</span>
          <span class="badge" *ngIf="categoryLabel">{{ categoryLabel }}</span>
          <span class="badge" *ngIf="activity">{{ activity }}</span>
        </div>
        <div class="types"><span class="badge" *ngFor="let t of company.businessTypes">{{ labels[t] }}</span></div>
        <p class="meta">📍 {{ company.address.city }}<ng-container *ngIf="company.address.governorate !== company.address.city">, {{ company.address.governorate }}</ng-container></p>
        <p class="meta">
          <ng-container *ngIf="company.reviewCount; else noReviews">★ {{ company.rating | number: '1.1-1' }} ({{ company.reviewCount }} {{ 'ui.reviews' | t }}</ng-container>
          <ng-template #noReviews>{{ 'ui.no-reviews-yet' | t }}</ng-template>
        </p>
      </div>
    </a>
  `,
  // The card itself (border, radius, background) and the pills are the global .card and .badge classes.
  styles: [
    `
      .card { display: block; height: 100%; color: inherit; text-decoration: none; }
      .card:hover { border-color: var(--gold); }
      .cover { height: 90px; background: var(--selected-bg) center / cover; }
      .body { padding: 0 var(--space-4) var(--space-4); }
      .logo { display: block; width: 56px; height: 56px; margin-top: -28px; border: 3px solid var(--surface); border-radius: var(--radius-card); background: var(--surface); object-fit: cover; }
      .logo.letter { display: flex; align-items: center; justify-content: center; background: var(--primary); color: var(--on-primary); font-family: var(--font-heading); font-size: 22px; font-weight: 600; }
      h3 { margin: var(--space-2) 0 var(--space-1); font-size: var(--body-size); line-height: var(--body-line); }
      .tag { margin: 0 0 var(--space-2); font-size: var(--label-size); line-height: var(--label-line); }
      .types { display: flex; gap: var(--space-2); flex-wrap: wrap; margin: var(--space-2) 0; }
      .badge.kind { font-weight: 600; }
      .meta { margin: var(--space-1) 0; font-size: var(--label-size); line-height: var(--label-line); }
    `,
  ],
})
export class CompanyCardComponent {
  @Input({ required: true }) company!: CompanyRecord;
  /** Name of the provider's service category, resolved by the page from the real category rows (optional). */
  @Input() categoryLabel = '';
  readonly labels = BUSINESS_TYPE_LABELS;
  get kindLabel(): string {
    return COMPANY_TYPE_LABELS[companyKind(this.company)];
  }
  get activity(): string {
    return activityLabel(this.company.equipmentActivity);
  }
}
