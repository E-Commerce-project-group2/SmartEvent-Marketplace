import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, HostListener, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import type { SavedItem } from '../../../core/models/cart.model';
import { WishlistService } from '../../../core/services/wishlist.service';

@Component({
  selector: 'ensemble-wishlist-toggle',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, RouterLink],
  template: `
    @if (iconOnly()) {
      @if (user()) {
        <button type="button" class="wishlist-heart" [class.active]="saved()" [attr.aria-pressed]="saved()" [attr.aria-label]="(saved() ? 'Remove from wishlist' : 'Save to wishlist') | tr" (click)="toggle()">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.1C.5 8.6 2.3 5 6 5c2 0 3.5 1.1 4.5 2.4C11.5 6.1 13 5 15 5c3.7 0 5.5 3.6 4 6.9-2.5 4.5-10 9.1-10 9.1z" [attr.fill]="saved() ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2"/></svg>
        </button>
        @if (error()) { <span class="error" role="alert">{{ error() | tr }}</span> }
      } @else {
        <a class="wishlist-heart" routerLink="/auth/login" [attr.aria-label]="'ui.sign-in-to-save' | t">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.1C.5 8.6 2.3 5 6 5c2 0 3.5 1.1 4.5 2.4C11.5 6.1 13 5 15 5c3.7 0 5.5 3.6 4 6.9-2.5 4.5-10 9.1-10 9.1z" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        </a>
      }
    } @else if (user()) {
      <button type="button" class="secondary" [attr.aria-pressed]="saved()" (click)="toggle()">
        {{ (saved() ? 'Remove from wishlist' : 'Save to wishlist') | tr }}
      </button>
      @if (error()) { <span class="error" role="alert">{{ error() | tr }}</span> }
    } @else {
      <a class="button secondary" routerLink="/auth/login">{{ 'ui.sign-in-to-save' | t }}</a>
    }
  `,
  styleUrls: ['../ensemble-page.css'],
})
export class WishlistToggleComponent {
  private readonly wishlist = inject(WishlistService);
  readonly user = inject(AuthService).user;
  readonly type = input.required<SavedItem['type']>();
  readonly refId = input.required<string>();
  /** Shows a heart icon instead of the "Save to wishlist" text button. Same toggle(), same saved() state. */
  readonly iconOnly = input(false);
  readonly error = signal('');
  private readonly changes = signal(0);

  readonly saved = computed(() => {
    this.changes();
    const id = this.user()?.id;
    return !!id && this.wishlist.list(id).some((item) => item.type === this.type() && item.refId === this.refId());
  });

  @HostListener('window:storage', ['$event'])
  refresh(event: StorageEvent): void {
    if (event.key === null || event.key === 'ensemble.wishlist.' + this.user()?.id) {
      this.changes.update((value) => value + 1);
    }
  }

  toggle(): void {
    const id = this.user()?.id;
    if (!id) return;
    try {
      this.wishlist.toggle(id, this.type(), this.refId());
      this.changes.update((value) => value + 1);
      this.error.set('');
    } catch {
      this.error.set('Your wishlist could not be saved.');
    }
  }
}
