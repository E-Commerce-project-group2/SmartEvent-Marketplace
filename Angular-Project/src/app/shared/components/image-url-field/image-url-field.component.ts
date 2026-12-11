import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAX_IMAGE_LINKS, MAX_UPLOADED_PHOTOS, imageLinksError, isUploadedPhoto } from '../../../core/services/image-links';
import { imageFileToDataUrl } from '../../../core/auth/image-upload';
import type { ImageLink } from '../../../core/services/image-links';
import { SafeImageComponent } from '../safe-image/safe-image.component';

/**
 * IMG-01: an editable list of photo links with a preview, the shared validation and the shared form-error style. It edits a copy
 * and emits the whole list on every change, so the page keeps the one source of truth. Standalone: a module that declares a page using
 * it imports it (CompanyModule does, for Manage Products).
 */
@Component({
  selector: 'app-image-url-field',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, NgFor, NgIf, FormsModule, SafeImageComponent],
  template: `
    <div class="row" *ngFor="let link of links; let i = index">
      <div class="thumb"><app-safe-image [src]="link.url" [alt]="link.alt" fallbackText="No preview"></app-safe-image></div>
      <p class="form-label uploaded" *ngIf="uploaded(link.url); else linkInput">{{ 'Photo from your computer' | tr }} {{ i + 1 }}</p>
      <ng-template #linkInput>
        <label class="form-label" [attr.for]="idPrefix + '-url-' + i">{{ 'ui.photo-link' | t }} {{ i + 1 }}
          <input [id]="idPrefix + '-url-' + i" [name]="idPrefix + 'Url' + i" class="form-control" type="url" [placeholder]="'ui.https-3' | t" [ngModel]="link.url" (ngModelChange)="edit(i, 'url', $event)" />
        </label>
      </ng-template>
      <label class="form-label" [attr.for]="idPrefix + '-alt-' + i">{{ 'reg.description' | t }}
        <input [id]="idPrefix + '-alt-' + i" [name]="idPrefix + 'Alt' + i" class="form-control" [ngModel]="link.alt" (ngModelChange)="edit(i, 'alt', $event)" />
      </label>
      <button type="button" class="btn btn-link" (click)="remove(i)" [attr.aria-label]="('Remove photo ' | tr) + (i + 1)">{{ 'ui.remove' | t }}</button>
    </div>
    <div class="actions">
      <label class="btn btn-primary upload" *ngIf="allowUpload" [class.disabled]="!canUpload">
        {{ (busy ? 'Preparing the photo…' : 'Choose photos from your computer') | tr }}
        <input class="visually-hidden" type="file" multiple accept="image/jpeg,image/png,image/webp" [disabled]="!canUpload" (change)="upload($any($event.target))" />
      </label>
      <button type="button" class="btn btn-secondary" (click)="add()" [disabled]="links.length >= max">{{ 'ui.add-a-photo-link' | t }}</button>
    </div>
    <p class="form-error" *ngIf="uploadError" role="alert">{{ uploadError | tr }}</p>
    <p class="form-error" *ngIf="showErrors && error" role="alert">{{ error | tr }}</p>
  `,
  styles: [`
    .row { display: grid; grid-template-columns: 72px minmax(0, 2fr) minmax(0, 1fr) auto; gap: var(--space-3); align-items: end; margin-bottom: var(--space-3); }
    .thumb { width: 72px; height: 72px; border-radius: var(--radius-control); overflow: hidden; }
    .uploaded { align-self: center; margin: 0; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .upload { position: relative; cursor: pointer; }
    .upload.disabled { opacity: 0.6; pointer-events: none; }
    @media (max-width: 640px) { .row { grid-template-columns: 72px 1fr; } .row label, .row button { grid-column: 1 / -1; } }
  `],
})
export class ImageUrlFieldComponent {
  @Input() links: ImageLink[] = [];
  @Input() max = MAX_IMAGE_LINKS;
  @Input() idPrefix = 'img';
  /** False when the page shows its own error for the photos (Manage Products does). */
  @Input() showErrors = true;
  /** True on Manage Products: photos can also be chosen from the computer (shrunk and kept in the record). */
  @Input() allowUpload = false;
  @Output() linksChange = new EventEmitter<ImageLink[]>();
  busy = false;
  uploadError = '';

  get error(): string {
    return this.links.some((link) => link.url) ? imageLinksError(this.links, this.max, this.allowUpload) : '';
  }

  uploaded(url: string): boolean {
    return this.allowUpload && isUploadedPhoto(url);
  }

  get canUpload(): boolean {
    return !this.busy && this.links.length < this.max && this.links.filter((l) => isUploadedPhoto(l.url)).length < MAX_UPLOADED_PHOTOS;
  }

  /** Photos chosen from the computer: each is shrunk to a small JPEG (no location data) and added as the next photo. */
  async upload(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    this.busy = true;
    this.uploadError = '';
    let links = [...this.links];
    try {
      for (const file of files) {
        const room = Math.min(this.max - links.length, MAX_UPLOADED_PHOTOS - links.filter((l) => isUploadedPhoto(l.url)).length);
        if (room <= 0) {
          this.uploadError = `You can choose up to ${MAX_UPLOADED_PHOTOS} photos from your computer for one product.`;
          break;
        }
        try {
          links = [...links, { url: await imageFileToDataUrl(file, 'gallery'), alt: '' }];
        } catch (e) {
          this.uploadError = e instanceof Error ? e.message : 'Could not read the image.';
        }
      }
      this.linksChange.emit(links);
    } finally {
      this.busy = false;
    }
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
