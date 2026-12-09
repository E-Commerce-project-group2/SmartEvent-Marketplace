import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { NgIf } from '@angular/common';
import { Component, DestroyRef, ElementRef, Input, afterNextRender, inject } from '@angular/core';

/** Layout shared by the auth pages: brand panel on the left, the page's card on the right. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [NgIf, TranslatePipe, TranslateTextPipe],
  template: `
    <div class="auth" [class.plain]="variant === 'plain'">
      <aside class="brand" aria-hidden="true">
        <span class="arc"></span>
        <div class="brand-body">
          <p class="logo">Ensemble</p>
          <span class="rule" *ngIf="variant === 'icons'"></span>
          <p class="tagline">{{ 'ui.venues-equipment-services-in-one-place' | t }}</p>
          <ul>
            <li>
              <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01" /></svg>
              <span>{{ 'ui.book-venues-rent-equipment-hire-services' | t }}</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z" /><path d="M8.6 12.2l2.3 2.3 4.6-4.8" /></svg>
              <span>{{ 'ui.trusted-approved-companies-across-jordan' | t }}</span>
            </li>
            <li>
              <svg viewBox="0 0 24 24"><path d="M6.5 7.2a7.5 7.5 0 0 1 11 0M4.6 11.4A7.6 7.6 0 0 1 12 5.6a7.6 7.6 0 0 1 7.4 7v1.6M7.2 19.5c-1-2-1.3-4-1-6 .5-3 2.8-4.9 5.8-4.9s5.6 2.4 5.6 5.4c0 1.6-2.2 2.2-3 .4M9.6 21c-1.7-2.8-2-5.8-1.1-7.8.6-1.3 2-2 3.6-2 2 0 3.4 1.6 3.4 3M13.2 21.4c-2-1.7-3-4-3-6.6 0-1.3 1-2 2.3-2s2 1 2.3 2.6c.6 2.4 2.4 2.8 4 1.7" /></svg>
              <span>{{ 'ui.sign-in-with-your-face-or-fingerprint' | t }}</span>
            </li>
          </ul>
        </div>
      </aside>
      <section class="panel">
        <div class="card card-body auth-card" [class.wide]="wide" [class.fit]="fit"><ng-content></ng-content></div>
      </section>
    </div>
  `,
  // Colours and fonts are the design tokens only.
  styleUrls: ['./auth-shell.brand.css', './auth-shell.layout.css'], // brand first: the layout file's media queries override it
})
export class AuthShellComponent {
  @Input() wide = false;
  /** 'icons' (login): icons and a glowing arc. 'plain' (register): gold dashes and a quiet arc. */
  @Input() variant: 'icons' | 'plain' = 'icons';
  /** Desktop: the card never grows past the space between navbar and footer; the page marks which part may scroll inside it. */
  @Input() fit = false;

  /**
   * The pages size themselves to the space between the navbar and the footer (--auth-chrome, read by the auth CSS). Those
   * belong to the public layout, so their real height is measured instead of assumed. On a desktop, a card that is still
   * taller than that space after the CSS has shrunk everything (a short browser window) is scaled down so the page never
   * scrolls. A "fit" card is scaled to at least 80%; a step still taller than that scrolls inside the card.
   */
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    const root = document.documentElement;
    let observer: ResizeObserver | null = null;
    let steps: MutationObserver | null = null;
    const update = (): void => {
      const navbar = document.querySelector<HTMLElement>('app-navbar');
      const footer = document.querySelector<HTMLElement>('app-footer');
      const chrome = (navbar?.offsetHeight ?? 60) + (footer?.offsetHeight ?? 80);
      root.style.setProperty('--auth-chrome', `${chrome}px`);
      this.scaleCard(chrome);
    };
    afterNextRender(() => {
      update();
      observer = new ResizeObserver(update);
      const card = this.card();
      // app-navbar and app-footer are inline elements, which a ResizeObserver does not report: watch the page body as well.
      for (const el of [document.body, card, card?.firstElementChild ?? null]) {
        if (el) observer.observe(el);
      }
      window.addEventListener('resize', update);
      // A new wizard step swaps elements inside a card whose height is capped, so the size alone does not change.
      steps = new MutationObserver(update);
      if (card) steps.observe(card, { childList: true, subtree: true });
    });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      steps?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--auth-chrome');
    });
  }

  private card(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.auth-card');
  }

  private scaleCard(chrome: number): void {
    const card = this.card();
    const panel = card?.parentElement;
    if (!card || !panel) return;
    card.style.zoom = '';
    card.style.maxHeight = '';
    if (window.innerWidth <= 860) return;
    const padding = parseFloat(getComputedStyle(panel).paddingTop) * 2;
    const free = window.innerHeight - chrome - padding - 4; // 4px for sub-pixel rounding
    // A "fit" card clips its step: add back the part of the step that is hidden to get the card's full height.
    const step = this.fit ? card.querySelector<HTMLElement>('.step') : null;
    const natural = card.getBoundingClientRect().height + (step ? step.scrollHeight - step.clientHeight : 0);
    if (free <= 0 || natural <= free) return;
    // Scaled down, but never below a readable size: past that, a fit card's step scrolls inside it.
    const zoom = Math.max(this.fit ? 0.8 : 0.6, free / natural);
    card.style.zoom = String(zoom);
    if (this.fit) card.style.maxHeight = `${free / zoom}px`;
  }

}
