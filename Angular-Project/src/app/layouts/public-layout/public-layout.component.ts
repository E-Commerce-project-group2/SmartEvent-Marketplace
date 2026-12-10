import { Component, computed, inject } from '@angular/core';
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
  private readonly path = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(event => this.primaryPath(this.router.parseUrl(event.urlAfterRedirects))),
    ),
    { initialValue: this.primaryPath(this.router.getCurrentNavigation()?.finalUrl ?? this.router.parseUrl(this.router.url)) },
  );
  readonly showSiteChrome = computed(() => this.path() !== 'auth/login' && this.path() !== 'auth/register');
  readonly expandedFooter = computed(() => ['', 'about', 'contact'].includes(this.path()));

  private primaryPath(url: UrlTree): string {
    return url.root.children[PRIMARY_OUTLET]?.segments.map(segment => segment.path).join('/') ?? '';
  }
}
