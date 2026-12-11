import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { compressImageFile } from '../../../core/services/image-compression';
import { removeImageBackground } from '../../../core/services/background-removal';
import { MAX_UPLOADED_PHOTOS } from '../../../core/services/image-links';
import type { ImageLink } from '../../../core/services/image-links';
import { SafeImageComponent } from '../safe-image/safe-image.component';

/**
 * PROD-13: picks photos from the device (or drags them in), compresses each to a small JPEG data address, and emits the
 * whole list — the same `[images]`/`(imagesChange)` contract ImageUrlFieldComponent used, so a page swaps the tag and
 * nothing else changes. The first photo is always the primary one shown everywhere else in the app; "Make primary"
 * reorders the list rather than adding a separate flag. Standalone: a module that declares a page using it imports it.
 *
 * AI Background Removal (brief #10, approved option B): an optional, reviewed step per photo. The removal runs entirely
 * in the browser (core/services/background-removal.ts); the seller sees the original and the processed photo side by
 * side and must press "Use this version" before anything changes — the original stays exactly as it was until then.
 */
@Component({
  selector: 'app-image-upload',
  standalone: true,
  imports: [NgFor, NgIf, TranslatePipe, TranslateTextPipe, SafeImageComponent],
  template: `
    <div class="thumbs" *ngIf="images.length">
      <div class="thumb" *ngFor="let image of images; let i = index">
        <app-safe-image [src]="image.url" [alt]="image.alt" fallbackText="No preview" [eager]="i === 0"></app-safe-image>
        <span class="badge primary-badge" *ngIf="i === 0">{{ 'ui.primary-photo' | t }}</span>
        <div class="thumb-actions">
          <button type="button" class="btn btn-link" *ngIf="i !== 0" (click)="makePrimary(i)">{{ 'ui.make-primary' | t }}</button>
          <button type="button" class="btn btn-link" (click)="removeBackgroundFor(i)" [disabled]="bgBusyIndex !== null">{{ (bgBusyIndex === i ? 'ui.removing-background' : 'ui.remove-background') | t }}</button>
          <button type="button" class="btn btn-link" (click)="remove(i)" [attr.aria-label]="('Remove photo ' | tr) + (i + 1)">{{ 'ui.remove' | t }}</button>
        </div>
      </div>
    </div>

    <div class="bg-review" *ngIf="bgReview as review">
      <p class="form-hint">{{ 'ui.compare-and-choose' | t }}</p>
      <div class="bg-review-row">
        <div class="bg-review-col">
          <p class="text-caption text-muted">{{ 'ui.original' | t }}</p>
          <app-safe-image [src]="review.original" alt="" fallbackText="No preview"></app-safe-image>
        </div>
        <div class="bg-review-col">
          <p class="text-caption text-muted">{{ 'ui.background-removed' | t }}</p>
          <app-safe-image [src]="review.processed" alt="" fallbackText="No preview"></app-safe-image>
        </div>
      </div>
      <div class="bg-review-actions">
        <button type="button" class="btn btn-primary" (click)="applyBackgroundRemoval()">{{ 'ui.use-this-version' | t }}</button>
        <button type="button" class="btn btn-secondary" (click)="discardBackgroundRemoval()">{{ 'ui.keep-original' | t }}</button>
      </div>
    </div>
    <p class="form-error" *ngIf="bgError" role="alert">{{ bgError | tr }}</p>

    <label
      class="dropzone"
      *ngIf="images.length < max"
      [class.busy]="busy"
      [attr.for]="idPrefix + '-file'"
      (dragover)="onDragOver($event)"
      (dragleave)="dragOver = false"
      (drop)="onDrop($event)"
      [class.dragover]="dragOver"
    >
      <span *ngIf="!busy">{{ 'ui.drag-photos-here-or-click-to-add' | t }}</span>
      <span *ngIf="busy">{{ 'ui.compressing' | t }}</span>
      <input
        [id]="idPrefix + '-file'"
        type="file"
        class="visually-hidden"
        accept="image/jpeg,image/png,image/webp"
        multiple
        [disabled]="busy"
        (change)="onFilesSelected($event)"
      />
    </label>
    <p class="form-hint">{{ 'ui.choose-up-to' | t }} {{ max }} {{ 'ui.photos-2' | t }}</p>
    <p class="form-error" *ngIf="uploadError" role="alert">{{ uploadError | tr }}</p>
  `,
  styles: [`
    .thumbs { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-bottom: var(--space-3); }
    .thumb { position: relative; width: 96px; }
    .thumb app-safe-image { display: block; width: 96px; height: 96px; border-radius: var(--radius-control); overflow: hidden; }
    .primary-badge { position: absolute; inset-block-start: var(--space-2); inset-inline-start: var(--space-2); font-size: 11px; background: var(--success-bg); color: var(--success); }
    .thumb-actions { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin-block-start: 4px; }
    .thumb-actions .btn { padding: 0; font-size: var(--caption-size); white-space: normal; text-align: start; }
    .dropzone {
      display: flex; align-items: center; justify-content: center; text-align: center;
      border: 2px dashed var(--border-color); border-radius: var(--radius-control);
      padding: var(--space-3); min-height: 72px; cursor: pointer; color: var(--text-muted);
    }
    .dropzone.dragover { border-color: var(--primary); background: var(--selected-bg); }
    .dropzone.busy { cursor: progress; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .bg-review { margin-bottom: var(--space-3); padding: var(--space-3); border: 1px solid var(--border-color); border-radius: var(--radius-control); background: var(--background); }
    .bg-review-row { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .bg-review-col { width: 140px; }
    .bg-review-col app-safe-image { display: block; width: 140px; height: 140px; border-radius: var(--radius-control); overflow: hidden; }
    .bg-review-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
  `],
})
export class ImageUploadComponent {
  @Input() images: ImageLink[] = [];
  @Input() max = MAX_UPLOADED_PHOTOS;
  @Input() idPrefix = 'img-upload';
  @Input() fallbackAlt = '';
  @Output() imagesChange = new EventEmitter<ImageLink[]>();

  busy = false;
  dragOver = false;
  uploadError = '';

  /** AI Background Removal: which photo is being processed (null = none), the error from the last attempt, and the
   * pending result waiting for the seller's review. Nothing in `images` changes until applyBackgroundRemoval(). */
  bgBusyIndex: number | null = null;
  bgError = '';
  bgReview: { index: number; original: string; processed: string } | null = null;

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = true;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    if (event.dataTransfer?.files.length) void this.addFiles(event.dataTransfer.files);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) void this.addFiles(input.files);
    input.value = '';
  }

  private async addFiles(fileList: FileList): Promise<void> {
    this.uploadError = '';
    const room = this.max - this.images.length;
    if (room <= 0) return;
    const files = Array.from(fileList).slice(0, room);
    this.busy = true;
    try {
      const added: ImageLink[] = [];
      for (const file of files) {
        try {
          const { dataUrl } = await compressImageFile(file);
          added.push({ url: dataUrl, alt: this.fallbackAlt });
        } catch (error) {
          this.uploadError = error instanceof Error ? error.message : 'This file could not be read as a picture.';
        }
      }
      if (added.length) this.imagesChange.emit([...this.images, ...added]);
    } finally {
      this.busy = false;
    }
  }

  makePrimary(index: number): void {
    if (index <= 0 || index >= this.images.length) return;
    const next = [...this.images];
    const [chosen] = next.splice(index, 1);
    next.unshift(chosen);
    this.imagesChange.emit(next);
  }

  remove(index: number): void {
    this.imagesChange.emit(this.images.filter((_, i) => i !== index));
    if (this.bgReview?.index === index) this.bgReview = null;
  }

  /** Processes a copy; the photo at `index` is untouched until the seller presses "Use this version". */
  async removeBackgroundFor(index: number): Promise<void> {
    const image = this.images[index];
    if (!image || this.bgBusyIndex !== null) return;
    this.bgError = '';
    this.bgReview = null;
    this.bgBusyIndex = index;
    try {
      const { dataUrl } = await removeImageBackground(image.url);
      this.bgReview = { index, original: image.url, processed: dataUrl };
    } catch (error) {
      this.bgError = error instanceof Error ? error.message : 'The background could not be removed. The original photo is unchanged.';
    } finally {
      this.bgBusyIndex = null;
    }
  }

  applyBackgroundRemoval(): void {
    if (!this.bgReview) return;
    const { index, processed } = this.bgReview;
    const next = this.images.map((img, i) => (i === index ? { ...img, url: processed } : img));
    this.bgReview = null;
    this.imagesChange.emit(next);
  }

  discardBackgroundRemoval(): void {
    this.bgReview = null;
  }
}
