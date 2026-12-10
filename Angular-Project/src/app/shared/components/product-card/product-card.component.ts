import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Card for one product, service or venue in a list. It only shows what it is given.
 *
 * <app-product-card name="Gold chiavari chair" category="Furniture" [price]="2.5" priceSuffix="/ day"
 *   imageUrl="..." [link]="['/products', product.id]" [actionLabel]="'Add to cart' | tr" (action)="add(product)">
 * </app-product-card>
 *
 * Extra content: put a badge in the image corner with the [card-badge] attribute, and anything else (company, rating,
 * a second price) between the tags. Example: <app-product-card ...><span card-badge class="badge">For rent</span><p>Rent from ...</p></app-product-card>
 */
@Component({
  selector: 'app-product-card',
  standalone: false,
  templateUrl: './product-card.component.html',
  styleUrls: ['./product-card.component.css'],
})
export class ProductCardComponent {
  @Input() name = '';
  @Input() category = '';
  @Input() imageUrl = '';
  /** Leave empty (null) to hide the price, for example for "request a quote" items. */
  @Input() price: number | null = null;
  @Input() currency = 'JOD';
  /** Text after the price, for example "/ day". */
  @Input() priceSuffix = '';
  /** Router link to the details page, for example ['/products', id]. Leave empty for a card that is not a link. */
  @Input() link: string | unknown[] | null = null;
  /** Query params carried onto that link, for example { eventId }. Leave null for none. */
  @Input() linkQueryParams: Record<string, string> | null = null;
  /** Text of the button at the bottom. Leave empty for no button. */
  @Input() actionLabel = '';
  @Output() action = new EventEmitter<void>();
  /** Set when the image could not be loaded, so the card shows the placeholder instead of a broken picture. */
  imageFailed = false;
}
