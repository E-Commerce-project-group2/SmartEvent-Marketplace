import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, Input } from '@angular/core';

/** Layout shared by the auth pages: brand panel on the left, the page's card on the right. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe],
  template: `
    <div class="auth">
      <aside class="brand" aria-hidden="true">
        <div class="orbit"></div>
        <p class="logo">Ensemble</p>
        <p class="tagline">{{ 'ui.venues-equipment-services-in-one-place' | t }}</p>
        <ul>
          <li>{{ 'ui.book-venues-rent-equipment-hire-services' | t }}</li>
          <li>{{ 'ui.trusted-approved-companies-across-jordan' | t }}</li>
          <li>{{ 'ui.sign-in-with-your-face-or-fingerprint' | t }}</li>
        </ul>
      </aside>
      <section class="panel">
        <div class="card card-body auth-card" [class.wide]="wide"><ng-content></ng-content></div>
      </section>
    </div>
  `,
  // Only the two-column layout and the Navy brand panel are specific to the auth pages. The card is the global .card.
  styles: [
    `
      :host { display: block; background: var(--background); }
      .auth { display: grid; grid-template-columns: minmax(300px, 5fr) 7fr; min-height: calc(100vh - 120px); }
      .brand {
        position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-start; gap: var(--space-3);
        padding: var(--space-8) var(--space-7); color: var(--on-primary); font-family: var(--font-body);
        background: radial-gradient(circle at 15% 10%, color-mix(in srgb, var(--gold) 34%, transparent), transparent 46%), linear-gradient(160deg, var(--primary-hover), var(--primary) 70%);
      }
      .orbit {
        position: absolute; right: -180px; bottom: -180px; width: 460px; height: 460px; border-radius: 50%;
        border: 1px solid color-mix(in srgb, var(--gold) 35%, transparent);
        box-shadow: 0 0 0 48px color-mix(in srgb, var(--gold) 6%, transparent), 0 0 0 49px color-mix(in srgb, var(--gold) 22%, transparent), 0 0 0 112px color-mix(in srgb, var(--gold) 4%, transparent);
      }
      .logo { margin: 0; font-family: var(--font-heading); font-weight: 600; font-size: var(--h1-size); line-height: var(--h1-line); }
      .tagline { margin: 0; max-width: 26ch; font-size: 18px; line-height: 28px; }
      ul { margin: var(--space-5) 0 0; padding: 0; list-style: none; display: grid; gap: var(--space-3); font-size: var(--label-size); line-height: var(--label-line); color: color-mix(in srgb, var(--on-primary) 82%, transparent); }
      li::before { content: ''; display: inline-block; width: 16px; height: 1px; margin-inline-end: var(--space-3); vertical-align: middle; background: var(--gold); }
      .panel { display: flex; justify-content: center; align-items: center; padding: var(--space-6) var(--space-4); }
      .auth-card { width: 100%; max-width: 440px; animation: rise .45s ease backwards; /* not "both": a finished transform animation would keep the card a containing block and clip the Face ID modal */ }
      .auth-card.wide { max-width: 580px; }
      @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
      @media (max-width: 860px) {
        .auth { grid-template-columns: 1fr; align-content: start; min-height: 0; }
        .brand { padding: var(--space-5); gap: var(--space-1); }
        .logo { font-size: var(--h2-size); line-height: var(--h2-line); }
        .tagline { font-size: var(--label-size); line-height: var(--label-line); }
        ul, .orbit { display: none; }
        .panel { padding: var(--space-4) var(--space-3) var(--space-6); }
      }
      @media (prefers-reduced-motion: reduce) { .auth-card { animation: none; } }
    `,
  ],
})
export class AuthShellComponent {
  @Input() wide = false;
}
