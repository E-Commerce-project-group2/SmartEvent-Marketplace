import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Design-style multi-select for a Decoration & Design service (SERV-03). The parent owns the chosen list and is told
 * about each tick. Split out of ServiceProviderManageServicesComponent so each component's styles stay under 8 kB.
 */
@Component({
  selector: 'app-design-style-picker',
  standalone: false,
  templateUrl: './design-style-picker.component.html',
  styleUrls: ['./design-style-picker.component.css'],
})
export class DesignStylePickerComponent {
  @Input() label = '';
  @Input() options: readonly string[] = [];
  @Input() selected: readonly string[] = [];
  @Output() readonly toggled = new EventEmitter<{ style: string; checked: boolean }>();
}
