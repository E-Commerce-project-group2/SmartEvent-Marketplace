import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { compressImageFile } from '../../../core/services/image-compression';
import { MAX_UPLOAD_IMAGES } from '../../../core/services/image-links';
import type { ImageLink } from '../../../core/services/image-links';
import { SafeImageComponent } from '../safe-image/safe-image.component';

/**
 * PROD-13: picks photos from the device (or drags them in), compresses each to a small JPEG data address, and emits the
 * whole list — the same `[images]`/`(imagesChange)` contract ImageUrlFieldComponent used, so a page swaps the tag and
 * nothing else changes. The first photo is always the primary one shown everywhere else in the app; "Make primary"
 * reorders the list rather than adding a separate flag. Standalone: a module that declares a page using it imports it.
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
          <button type="button" class="btn btn-link" (click)="remove(i)" [attr.aria-label]="('Remove photo ' | tr) + (i + 1)">{{ 'ui.remove' | t }}</button>
        </div>
      </div>
    </div>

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
    .thumb-actions .btn { padding: 0; font-size: var(--caption-size); }
    .dropzone {
      display: flex; align-items: center; justify-content: center; text-align: center;
      border: 2px dashed var(--border-color); border-radius: var(--radius-control);
      padding: var(--space-3); min-height: 72px; cursor: pointer; color: var(--text-muted);
    }
    .dropzone.dragover { border-color: var(--primary); background: var(--selected-bg); }
    .dropzone.busy { cursor: progress; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  `],
})
export class ImageUploadComponent {
  @Input() images: ImageLink[] = [];
  @Input() max = MAX_UPLOAD_IMAGES;
  @Input() idPrefix = 'img-upload';
  @Input() fallbackAlt = '';
  @Output() imagesChange = new EventEmitter<ImageLink[]>();

  busy = false;
  dragOver = false;
  uploadError = '';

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
  }
}
