import { DOCUMENT } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';

let nextModalId = 1;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The one modal used everywhere (add, edit, delete, details, confirm).
 * It only handles presentation and keyboard behavior. The page that uses it owns the form and the save logic.
 *
 * <app-modal [open]="isOpen" [title]="'Add product' | tr" size="md" (closed)="isOpen = false">
 *   ...your content...
 *   <ng-container modal-footer> ...your buttons... </ng-container>
 * </app-modal>
 */
@Component({
  selector: 'app-modal',
  standalone: false,
  templateUrl: './modal.component.html',
  styleUrls: ['./modal.component.css'],
})
export class ModalComponent implements OnChanges, OnDestroy {
  private readonly document = inject(DOCUMENT);

  /** true shows the modal. The parent owns this value. */
  @Input() open = false;
  /** Heading text. Also used as the accessible name of the dialog. */
  @Input() title = '';
  @Input() size: 'sm' | 'md' | 'lg' = 'md';
  /** Set to false for forms where an accidental click outside must not close the modal. */
  @Input() closeOnBackdrop = true;
  /** Emitted when the user asks to close (X button, Escape, click outside). The parent sets open = false. */
  @Output() closed = new EventEmitter<void>();

  @ViewChild('dialog') private dialog?: ElementRef<HTMLElement>;

  readonly titleId = `app-modal-title-${nextModalId++}`;
  private previouslyFocused: HTMLElement | null = null;
  private locked = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open']) return;
    if (this.open) {
      this.previouslyFocused = this.document.activeElement as HTMLElement | null;
      this.lockScroll(true);
      // wait one tick so the dialog exists in the page before we move focus into it
      setTimeout(() => this.focusFirst());
    } else {
      this.lockScroll(false);
      this.previouslyFocused?.focus();
      this.previouslyFocused = null;
    }
  }

  ngOnDestroy(): void {
    // removed while open (for example with *ngIf): still give focus back to the opener
    if (this.open) this.previouslyFocused?.focus();
    this.lockScroll(false);
  }

  close(): void {
    this.closed.emit();
  }

  onBackdropMouseDown(event: MouseEvent): void {
    // only a click on the dark area itself closes, not a click inside the dialog
    if (this.closeOnBackdrop && event.target === event.currentTarget) this.close();
  }

  /** Listens on the whole page while open, so Escape and Tab keep working even if the focused button was removed. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.open) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key !== 'Tab') return;

    // keep Tab and Shift+Tab inside the dialog
    const items = this.focusableItems();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = this.document.activeElement as HTMLElement | null;
    const inside = !!active && !!this.dialog?.nativeElement.contains(active);
    if (!inside) {
      // focus was lost (for example the button that had it was removed): bring it back into the dialog
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && (active === first || active === this.dialog?.nativeElement)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private focusableItems(): HTMLElement[] {
    const root = this.dialog?.nativeElement;
    return root ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
  }

  /** Focus the first field in the body; if there is none, the first button; otherwise the dialog itself. */
  private focusFirst(): void {
    const root = this.dialog?.nativeElement;
    if (!root) return;
    const inBody = root.querySelector<HTMLElement>(`.modal-body :is(${FOCUSABLE})`);
    (inBody ?? this.focusableItems()[0] ?? root).focus();
  }

  private lockScroll(lock: boolean): void {
    if (lock === this.locked) return;
    this.locked = lock;
    this.document.body.classList.toggle('modal-open', lock);
  }
}
