import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAX_IMAGE_LINKS, imageLinksError } from '../../../core/services/image-links';
import type { ImageLink } from '../../../core/services/image-links';
import { SafeImageComponent } from './safe-image.component';

/**
 * IMG-01: an editable list of photo links with a preview, the shared validation and the shared form-error style. It edits a copy
 * and emits the whole list on every change, so the page keeps the one source of truth. Proposed for `shared/` (Starter owner);
 * Manage Products adopts it once it is imported by the module that declares that page (see PROPOSALS.md).
 */
@Component({
  selector: 'app-image-url-field',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, NgFor, NgIf, FormsModule, SafeImageComponent],
  template: `
    <div class="row" *ngFor="let link of links; let i = index">
      <div class="thumb"><app-safe-image [src]="link.url" [alt]="link.alt" fallbackText="No preview"></app-safe-image></div>
      <label class="form-label" [attr.for]="idPrefix + '-url-' + i">{{ 'ui.photo-link' | t }} {{ i + 1 }}
        <input [id]="idPrefix + '-url-' + i" [name]="idPrefix + 'Url' + i" class="form-control" type="url" [placeholder]="'ui.https-3' | t" [ngModel]="link.url" (ngModelChange)="edit(i, 'url', $event)" />
      </label>
      <label class="form-label" [attr.for]="idPrefix + '-alt-' + i">{{ 'reg.description' | t }}
        <input [id]="idPrefix + '-alt-' + i" [name]="idPrefix + 'Alt' + i" class="form-control" [ngModel]="link.alt" (ngModelChange)="edit(i, 'alt', $event)" />
      </label>
      <button type="button" class="btn btn-link" (click)="remove(i)" [attr.aria-label]="('Remove photo ' | tr) + (i + 1)">{{ 'ui.remove' | t }}</button>
    </div>
    <button type="button" class="btn btn-secondary" (click)="add()" [disabled]="links.length >= max">{{ 'ui.add-a-photo-link' | t }}</button>
    <p class="form-error" *ngIf="showErrors && error" role="alert">{{ error | tr }}</p>
  `,
  styles: [`
    .row { display: grid; grid-template-columns: 72px minmax(0, 2fr) minmax(0, 1fr) auto; gap: var(--space-3); align-items: end; margin-bottom: var(--space-3); }
    .thumb { width: 72px; height: 72px; border-radius: var(--radius-control); overflow: hidden; }
    @media (max-width: 640px) { .row { grid-template-columns: 72px 1fr; } .row label, .row button { grid-column: 1 / -1; } }
  `],
})
export class ImageUrlFieldComponent {
  @Input() links: ImageLink[] = [];
  @Input() max = MAX_IMAGE_LINKS;
  @Input() idPrefix = 'img';
  /** False when the page shows its own error for the photos (Manage Products does). */
  @Input() showErrors = true;
  @Output() linksChange = new EventEmitter<ImageLink[]>();

  get error(): string {
    return this.links.some((link) => link.url) ? imageLinksError(this.links, this.max) : '';
  }

  add(): void {
    if (this.links.length < this.max) this.linksChange.emit([...this.links, { url: '', alt: '' }]);
  }

  remove(index: number): void {
    this.linksChange.emit(this.links.filter((_, i) => i !== index));
  }

  edit(index: number, field: 'url' | 'alt', value: string): void {
    this.linksChange.emit(this.links.map((link, i) => (i === index ? { ...link, [field]: value } : link)));
  }
}
