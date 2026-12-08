import { Component, inject } from '@angular/core';
import { roleHome } from '../../../../../core/auth/auth.models';
import { AuthService } from '../../../../../core/auth/auth.service';

/** Access Denied (403): shown when a signed-in user opens a page their role cannot use. */
@Component({
  selector: 'app-forbidden',
  standalone: false,
  templateUrl: './forbidden.component.html',
  styleUrls: ['./forbidden.component.css'],
})
export class ForbiddenComponent {
  private readonly auth = inject(AuthService);
  readonly user = this.auth.user;
  homeUrl(): string {
    const u = this.auth.user();
    return u ? roleHome(u.role) : '/';
  }
}
