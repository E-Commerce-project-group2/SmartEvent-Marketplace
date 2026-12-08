import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';

@Component({
  selector: 'ensemble-cart-badge',
  standalone: true,
  imports: [RouterLink],
  template: `<a routerLink="/cart" [attr.aria-label]="'Shopping cart, ' + count() + ' items'">Cart <span>{{ count() }}</span></a>`,
  styles: [`a { color: inherit; } span { font-weight: 700; }`],
})
export class CartBadgeComponent {
  readonly count = inject(CartService).count;
}
