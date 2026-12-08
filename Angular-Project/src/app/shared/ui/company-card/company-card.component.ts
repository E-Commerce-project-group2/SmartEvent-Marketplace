import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { BUSINESS_TYPE_LABELS } from '../../../core/data/user-company.models';
import type { CompanyRecord } from '../../../core/data/user-company.models';

/** Card used by Companies Listing (COMP-04) and Advanced Search (SRCH-03). */
@Component({
  selector: 'app-company-card',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <a class="card" [routerLink]="['/companies', company.slug]">
      <div class="cover" [style.background-image]="company.cover ? 'url(' + company.cover + ')' : null"></div>
      <div class="body">
        <img *ngIf="company.logo; else noLogo" class="logo" [src]="company.logo" alt="" />
        <ng-template #noLogo><span class="logo letter">{{ company.name.charAt(0) }}</span></ng-template>
        <h3>{{ company.name }}</h3>
        <p class="tag" *ngIf="company.tagline">{{ company.tagline }}</p>
        <div class="types"><span *ngFor="let t of company.businessTypes">{{ labels[t] }}</span></div>
        <p class="meta">📍 {{ company.address.city }}<ng-container *ngIf="company.address.governorate !== company.address.city">, {{ company.address.governorate }}</ng-container></p>
        <p class="meta">
          <ng-container *ngIf="company.reviewCount; else noReviews">★ {{ company.rating | number: '1.1-1' }} ({{ company.reviewCount }} reviews)</ng-container>
          <ng-template #noReviews>No reviews yet</ng-template>
        </p>
      </div>
    </a>
  `,
  styles: [
    `
      .card { display: block; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; text-decoration: none; color: inherit; background: #fff; height: 100%; }
      .card:hover { box-shadow: 0 4px 14px rgba(0, 0, 0, .12); }
      .cover { height: 90px; background: #c7d2fe center / cover; }
      .body { padding: 0 14px 14px; }
      .logo { width: 56px; height: 56px; border-radius: 12px; border: 3px solid #fff; margin-top: -28px; object-fit: cover; background: #fff; display: block; }
      .logo.letter { display: flex; align-items: center; justify-content: center; background: #4338ca; color: #fff; font-weight: 700; font-size: 22px; }
      h3 { margin: 8px 0 2px; font-size: 16px; }
      .tag { margin: 0 0 6px; color: #6b7280; font-size: 13px; }
      .types { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; }
      .types span { font-size: 11px; background: #e0e7ff; color: #1e1b4b; padding: 2px 8px; border-radius: 99px; }
      .meta { margin: 2px 0; font-size: 13px; color: #374151; }
    `,
  ],
})
export class CompanyCardComponent {
  @Input({ required: true }) company!: CompanyRecord;
  readonly labels = BUSINESS_TYPE_LABELS;
}
