import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Block } from '../../../features/ai/forms/kit';

/** Renders the result blocks of an AI feature. All values are bound as text, never as HTML. */
@Component({
  selector: 'app-ai-result',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, FormsModule, RouterLink],
  template: `
    <section class="block" *ngFor="let b of blocks" [class.warn]="b.kind === 'list' && b.tone === 'warn'" [class.ok]="b.kind === 'list' && b.tone === 'ok'">
      <h3 dir="auto">{{ b.title }}</h3>
      <ng-container [ngSwitch]="b.kind">
        <p *ngSwitchCase="'text'" class="text" dir="auto">{{ $any(b).text }}</p>
        <ul *ngSwitchCase="'list'"><li *ngFor="let i of $any(b).items" dir="auto">{{ i }}</li></ul>
        <div *ngSwitchCase="'table'" class="scroll">
          <table>
            <thead><tr><th *ngFor="let h of $any(b).head" scope="col">{{ h }}</th></tr></thead>
            <tbody><tr *ngFor="let r of $any(b).rows"><td *ngFor="let c of r" dir="auto">{{ c }}</td></tr></tbody>
          </table>
        </div>
        <div *ngSwitchCase="'cards'" class="cards">
          <article class="result-card" *ngFor="let c of $any(b).cards">
            <img *ngIf="c.image" [src]="c.image" alt="" loading="lazy" />
            <strong dir="auto">
              <a class="result-card-link" *ngIf="c.link; else plainTitle" [routerLink]="c.link">{{ c.title }}</a>
              <ng-template #plainTitle>{{ c.title }}</ng-template>
            </strong>
            <small>{{ c.subtitle }}</small>
          </article>
        </div>
        <div *ngSwitchCase="'images'" class="images">
          <figure *ngFor="let i of $any(b).items">
            <img [src]="i.url" [alt]="i.label" />
            <figcaption>{{ i.label | tr }} · <a [href]="i.url" [download]="'smartevent-ai.png'">{{ 'ui.download' | t }}</a></figcaption>
          </figure>
        </div>
        <svg *ngSwitchCase="'layout'" [attr.viewBox]="'-0.2 -0.2 ' + ($any(b).width + 0.4) + ' ' + ($any(b).length + 0.4)" role="img" [attr.aria-label]="'ui.seating-layout-sketch' | t">
          <rect x="0" y="0" [attr.width]="$any(b).width" [attr.height]="$any(b).length" class="room" />
          <ng-container *ngFor="let s of $any(b).shapes">
            <ellipse *ngIf="s.round" [attr.cx]="s.x + s.w / 2" [attr.cy]="s.y + s.h / 2" [attr.rx]="s.w / 2" [attr.ry]="s.h / 2" [attr.class]="s.type" />
            <rect *ngIf="!s.round" [attr.x]="s.x" [attr.y]="s.y" [attr.width]="s.w" [attr.height]="s.h" [attr.class]="s.type" />
          </ng-container>
        </svg>
        <div *ngSwitchCase="'draft'">
          <textarea [(ngModel)]="$any(b).text" rows="9" dir="auto" [attr.aria-label]="b.title"></textarea>
          <button type="button" (click)="copy($any(b).text)">{{ (copied ? 'Copied' : 'Copy') | tr }}</button>
          <button type="button" (click)="download($any(b).text)">{{ 'ui.download' | t }}</button>
        </div>
      </ng-container>
    </section>
  `,
  styles: [
    `
      .block { background: var(--surface); border: 1px solid var(--border-color); border-radius: var(--radius-card); padding: var(--space-4); margin-bottom: var(--space-4); }
      .block.warn { background: var(--warning-bg); color: var(--warning); }
      .block.ok { background: var(--success-bg); color: var(--success); }
      h3 { margin: 0 0 var(--space-3); font-size: 16px; }
      .text { white-space: pre-wrap; margin: 0; }
      .scroll { overflow-x: auto; }
      table { border-collapse: collapse; width: 100%; font-size: 13px; }
      th, td { border-bottom: 1px solid var(--border-color); padding: var(--space-2); text-align: start; vertical-align: top; white-space: pre-line; }
      .cards, .images { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
      .images { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
      article { border: 1px solid var(--border-color); border-radius: var(--radius-control); padding: var(--space-3); display: grid; gap: var(--space-1); }
      .result-card { position: relative; }
      .result-card-link { color: var(--primary); text-underline-offset: 3px; }
      .result-card-link::after { content: ""; position: absolute; inset: 0; border-radius: var(--radius-control); }
      .result-card-link:focus-visible::after { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
      img { max-width: 100%; border-radius: var(--radius-control); }
      figure { margin: 0; }
      figcaption { font-size: 12px; color: var(--text-muted); }
      svg { width: 100%; max-height: 480px; }
      .room { fill: var(--background); stroke: var(--primary); stroke-width: 0.08; }
      .stage { fill: var(--primary); }
      .screen { fill: var(--focus-ring); }
      .table, .seat { fill: var(--gold); }
      .aisle { fill: var(--surface); }
      textarea { width: 100%; box-sizing: border-box; font: inherit; padding: var(--space-2); border: 1px solid var(--input-border); border-radius: var(--radius-control); }
      button { margin-inline-end: var(--space-2); margin-top: var(--space-2); padding: var(--space-2) var(--space-4); border: 1px solid var(--input-border); border-radius: var(--radius-control); background: var(--surface); cursor: pointer; }
    `,
  ],
})
export class AiResultComponent {
  @Input({ required: true }) blocks: Block[] = [];
  copied = false;

  async copy(value: string): Promise<void> {
    await navigator.clipboard.writeText(value);
    this.copied = true;
  }

  download(value: string): void {
    const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'smartevent-ai.txt';
    link.click();
    URL.revokeObjectURL(url);
  }
}
