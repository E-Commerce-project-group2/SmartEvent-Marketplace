import { Component, Input } from '@angular/core';

/**
 * Title, short description and (optional) action buttons at the top of a page.
 *
 * <app-page-header [title]="'My orders' | tr" [description]="'Everything you bought or rented.' | tr">
 *   <a page-actions class="btn btn-primary" routerLink="/products">Shop</a>
 * </app-page-header>
 */
@Component({
  selector: 'app-page-header',
  standalone: false,
  templateUrl: './page-header.component.html',
})
export class PageHeaderComponent {
  @Input() title = '';
  @Input() description = '';
}
