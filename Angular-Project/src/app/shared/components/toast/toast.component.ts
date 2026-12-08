import { Component, inject } from '@angular/core';
import { ToastService } from './toast.service';
import type { Toast } from './toast.service';

/** Shows the messages sent through ToastService. Placed ONCE in app.component.html. */
@Component({
  selector: 'app-toast',
  standalone: false,
  templateUrl: './toast.component.html',
  styleUrls: ['./toast.component.css'],
})
export class ToastComponent {
  readonly toasts = inject(ToastService);

  trackById(_index: number, toast: Toast): number {
    return toast.id;
  }
}
