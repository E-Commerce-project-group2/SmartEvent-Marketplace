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
    @if (user()) {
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
