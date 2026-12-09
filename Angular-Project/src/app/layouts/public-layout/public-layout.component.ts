import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, PRIMARY_OUTLET, Router } from '@angular/router';
import type { UrlTree } from '@angular/router';
import { filter, map } from 'rxjs';

@Component({
  selector: 'app-public-layout',
  standalone: false,
  templateUrl: './public-layout.component.html',
  styleUrls: ['./public-layout.component.css'],
})
export class PublicLayoutComponent {
  private readonly router = inject(Router);
  readonly showSiteChrome = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(event => this.hasSiteChrome(this.router.parseUrl(event.urlAfterRedirects))),
    ),
    { initialValue: this.hasSiteChrome(this.router.getCurrentNavigation()?.finalUrl ?? this.router.parseUrl(this.router.url)) },
  );

  private hasSiteChrome(url: UrlTree): boolean {
    const path = url.root.children[PRIMARY_OUTLET]?.segments.map(segment => segment.path).join('/');
    return path !== 'auth/login' && path !== 'auth/register';
  }
}
