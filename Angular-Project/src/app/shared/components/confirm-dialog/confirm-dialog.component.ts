import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Yes / No question built on the shared modal.
 *
 * <app-confirm-dialog [open]="askDelete" [title]="'Delete product?' | tr" [message]="'This cannot be undone.' | tr"
 *   [confirmText]="'Delete' | tr" [danger]="true" (confirmed)="remove()" (cancelled)="askDelete = false">
 * </app-confirm-dialog>
 *
 * The parent closes it by setting `open` to false (in both handlers) and does the real work itself.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: false,
  templateUrl: './confirm-dialog.component.html',
})
export class ConfirmDialogComponent {
  @Input() open = false;
  @Input() title = 'Are you sure?';
  @Input() message = '';
  @Input() confirmText = 'Confirm';
  @Input() cancelText = 'Cancel';
  /** true makes the confirm button red (delete, reject). */
  @Input() danger = false;
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
}
