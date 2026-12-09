import { Component, Input } from '@angular/core';

/** Spinner with a text label. <app-loading></app-loading> or <app-loading [label]="'Loading orders...' | tr"></app-loading> */
@Component({
  selector: 'app-loading',
  standalone: false,
  templateUrl: './loading.component.html',
  styleUrls: ['./loading.component.css'],
})
export class LoadingComponent {
  @Input() label = 'Loading...';
}
