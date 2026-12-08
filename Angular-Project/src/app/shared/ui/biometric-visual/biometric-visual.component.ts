import { Component, Input } from '@angular/core';

export type ScanState = 'idle' | 'scanning' | 'success' | 'error';

/**
 * Face / fingerprint illustration with a scan animation. It only shows the state of a real verification
 * running on the device: it never reads a camera or a sensor and never decides the result.
 */
@Component({
  selector: 'app-biometric-visual',
  standalone: true,
  host: { '[attr.data-state]': 'state', '[style.width.px]': 'size', '[style.height.px]': 'size', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      @if (state === 'success') {
        <path class="tick" d="M19 33l9 9 17-19" stroke-width="4" />
      } @else if (method === 'face') {
        <path d="M8 20v-6a6 6 0 0 1 6-6h6M44 8h6a6 6 0 0 1 6 6v6M56 44v6a6 6 0 0 1-6 6h-6M20 56h-6a6 6 0 0 1-6-6v-6" />
        <path d="M23 24v4M41 24v4M32 26v11h-4M23 43c5 5 13 5 18 0" />
      } @else {
        <path d="M14 17c10-12 26-12 36 0M10 31c1-12 11-20 22-20s22 9 22 22v6M17 51c-3-6-3-12-2-18 2-9 8-14 17-14s17 7 17 16c0 5-7 7-9 1" />
        <path d="M24 56c-5-8-6-17-3-23 2-4 6-6 11-6 6 0 10 5 10 9M34 58c-6-5-9-12-9-20 0-4 3-6 7-6s6 3 7 8c2 7 7 8 12 5" />
      }
    </svg>
    @if (state === 'scanning') {
      <span class="beam"></span>
      <span class="pulse"></span>
    }
  `,
  styles: [
    `
      :host { position: relative; display: block; flex: none; color: var(--color-navy); transition: color .3s; }
      :host([data-state='scanning']) { color: var(--color-focus); }
      :host([data-state='success']) { color: var(--status-confirmed); }
      :host([data-state='error']) { color: var(--status-error); animation: shake .4s; }
      svg { width: 100%; height: 100%; }
      .beam {
        position: absolute; left: 4%; right: 4%; height: 2px; border-radius: 2px; background: var(--color-gold);
        box-shadow: 0 0 12px 3px rgba(198, 163, 102, .75); animation: sweep 1.6s ease-in-out infinite alternate;
      }
      .pulse { position: absolute; inset: -10%; border: 2px solid var(--color-gold); border-radius: 28%; animation: pulse 1.6s ease-out infinite; }
      .tick { stroke-dasharray: 48; animation: draw .5s ease forwards; }
      @keyframes sweep { from { top: 8%; } to { top: 90%; } }
      @keyframes pulse { from { opacity: .8; transform: scale(.92); } to { opacity: 0; transform: scale(1.18); } }
      @keyframes draw { from { stroke-dashoffset: 48; } to { stroke-dashoffset: 0; } }
      @keyframes shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
      @media (prefers-reduced-motion: reduce) { :host, .beam, .pulse, .tick { animation: none !important; } .beam { top: 50%; } }
    `,
  ],
})
export class BiometricVisualComponent {
  @Input({ required: true }) method!: 'face' | 'fingerprint';
  @Input() state: ScanState = 'idle';
  @Input() size = 56;
}
