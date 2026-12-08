import { Component, Input } from '@angular/core';

/** Layout shared by the auth pages: brand panel on the left, the page's card on the right. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  template: `
    <div class="auth">
      <aside class="brand" aria-hidden="true">
        <div class="orbit"></div>
        <p class="logo">Ensemble</p>
        <p class="tagline">Venues, equipment &amp; services in one place.</p>
        <ul>
          <li>Book venues, rent equipment, hire services</li>
          <li>Trusted, approved companies across Jordan</li>
          <li>Sign in with your face or fingerprint</li>
        </ul>
      </aside>
      <section class="panel">
        <div class="card" [class.wide]="wide"><ng-content></ng-content></div>
      </section>
    </div>
  `,
  styles: [
    `
      :host { display: block; background: var(--color-ivory); }
      .auth { display: grid; grid-template-columns: minmax(300px, 5fr) 7fr; min-height: calc(100vh - 120px); }
      .brand {
        position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-start; gap: var(--space-3);
        padding: var(--space-8) var(--space-7); color: var(--color-white); font-family: var(--font-ui);
        background: radial-gradient(circle at 15% 10%, rgba(198, 163, 102, .34), transparent 46%), linear-gradient(160deg, var(--color-navy-hover), var(--color-navy) 70%);
      }
      .orbit {
        position: absolute; right: -180px; bottom: -180px; width: 460px; height: 460px; border-radius: 50%;
        border: 1px solid rgba(198, 163, 102, .35);
        box-shadow: 0 0 0 48px rgba(198, 163, 102, .06), 0 0 0 49px rgba(198, 163, 102, .22), 0 0 0 112px rgba(198, 163, 102, .04);
      }
      .logo { margin: 0; font: 600 56px/64px var(--font-display); }
      .tagline { margin: 0; max-width: 26ch; font-size: 18px; line-height: 28px; }
      ul { margin: var(--space-5) 0 0; padding: 0; list-style: none; display: grid; gap: var(--space-3); font-size: 14px; line-height: 20px; color: rgba(255, 255, 255, .82); }
      li::before { content: ''; display: inline-block; width: 16px; height: 1px; margin-inline-end: var(--space-3); vertical-align: middle; background: var(--color-gold); }
      .panel { display: flex; justify-content: center; align-items: center; padding: var(--space-6) var(--space-4); }
      .card {
        box-sizing: border-box; width: 100%; max-width: 440px; padding: var(--space-6); background: var(--color-white); border: 1px solid var(--color-divider);
        border-radius: var(--radius-card); box-shadow: 0 24px 48px -24px rgba(17, 29, 53, .22); animation: rise .45s ease both;
      }
      .card.wide { max-width: 580px; }
      @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
      @media (max-width: 860px) {
        .auth { grid-template-columns: 1fr; align-content: start; min-height: 0; }
        .brand { padding: var(--space-5); gap: var(--space-1); }
        .logo { font-size: 32px; line-height: 40px; }
        .tagline { font-size: 14px; line-height: 20px; }
        ul, .orbit { display: none; }
        .panel { padding: var(--space-4) var(--space-3) var(--space-6); }
        .card { padding: var(--space-5) var(--space-4); }
      }
      @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
    `,
  ],
})
export class AuthShellComponent {
  @Input() wide = false;
}
