import { NgIf } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { TranslateTextPipe } from '../../../core/i18n/i18n.pipes';

/**
 * IMG-01: one way to show a photo that is an external link. Lazy loading, no referrer sent to the image host, and a placeholder
 * (with the text you give it) when the link is empty or the photo does not load, so a broken link never shows a broken image.
 * Reusable by any page: standalone, no services, design-system variables only. It is proposed for `shared/` (Starter owner).
 */
@Component({
  selector: 'app-safe-image',
  standalone: true,
  template: `
    <img *ngIf="src && !failed; else placeholder" [src]="src" [alt]="alt" [attr.loading]="eager ? 'eager' : 'lazy'" referrerpolicy="no-referrer" (error)="failed = true" />
    <ng-template #placeholder><span class="placeholder" role="img" [attr.aria-label]="alt || fallbackText">{{ fallbackText | tr }}</span></ng-template>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; }
    img, .placeholder { width: 100%; height: 100%; display: block; object-fit: cover; background: var(--disabled-bg); border-radius: inherit; }
    .placeholder { display: grid; place-items: center; padding: var(--space-3); box-sizing: border-box; color: var(--text-muted); font-size: var(--caption-size); text-align: center; }
  `],
  imports: [NgIf, TranslateTextPipe],
})
export class SafeImageComponent implements OnChanges {
  @Input() src = '';
  /** Description of the photo for screen readers. */
  @Input() alt = '';
  @Input() fallbackText = 'Image unavailable';
  /** True for the first photo on a page, so it is not lazy loaded. */
  @Input() eager = false;

  failed = false;

  ngOnChanges(): void {
    this.failed = false; // a new link gets a new chance
  }
}
