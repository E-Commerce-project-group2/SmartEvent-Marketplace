import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';

@Component({
  selector: 'ensemble-cart-badge',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, RouterLink],
  template: `<a routerLink="/cart" [attr.aria-label]="('Shopping cart, ' | tr) + count() + ' items'">{{ 'nav.cart' | t }} <span>{{ count() }}</span></a>`,
  styles: [`a { color: inherit; } span { font-weight: 700; }`],
})
export class CartBadgeComponent {
  readonly count = inject(CartService).count;
}
