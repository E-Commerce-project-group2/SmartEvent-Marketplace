import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { AiService } from '../../../core/ai/services/ai.service';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Block } from '../../../features/ai/forms/kit';
import { AiCardActionsComponent } from './ai-card-actions.component';
import { AiCartPlanComponent } from './ai-cart-plan.component';

/** Renders the result blocks of an AI feature. All values are bound as text, never as HTML. */
@Component({
  selector: 'app-ai-result',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, FormsModule, RouterLink, AiCardActionsComponent, AiCartPlanComponent],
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
            <app-ai-card-actions [card]="c"></app-ai-card-actions>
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
        <p *ngSwitchCase="'layout'" class="legend">{{ 'Legend: stage and screen (blue), tables or seats (gold), lights (orange), speakers (grey), entrance (green).' | tr }}</p>
        <div *ngSwitchCase="'schedule'">
          <div class="scroll">
            <table>
              <thead><tr><th scope="col">{{ 'Start' | tr }}</th><th scope="col">{{ 'End' | tr }}</th><th scope="col">{{ 'Item' | tr }}</th><th scope="col">{{ 'Type' | tr }}</th><th scope="col">{{ 'Speaker' | tr }}</th><th scope="col"></th></tr></thead>
              <tbody>
                <tr *ngFor="let i of $any(b).items; let n = index">
                  <td><input type="time" [(ngModel)]="i.start" [attr.aria-label]="'Start' | tr" /></td>
                  <td><input type="time" [(ngModel)]="i.end" [attr.aria-label]="'End' | tr" /></td>
                  <td><input type="text" dir="auto" maxlength="200" [(ngModel)]="i.title" [attr.aria-label]="'Item' | tr" /></td>
                  <td>
                    <select [(ngModel)]="i.kind" [attr.aria-label]="'Type' | tr">
                      <option value="session">{{ 'Session' | tr }}</option><option value="break">{{ 'Break' | tr }}</option><option value="other">{{ 'Other' | tr }}</option>
                    </select>
                  </td>
                  <td><input type="text" dir="auto" maxlength="120" [(ngModel)]="i.speaker" [attr.aria-label]="'Speaker' | tr" /></td>
                  <td><button type="button" (click)="$any(b).items.splice(n, 1)">{{ 'Remove' | tr }}</button></td>
                </tr>
              </tbody>
            </table>
          </div>
          <button type="button" (click)="$any(b).items.push({ start: '', end: '', title: '', speaker: '', kind: 'session' })">{{ 'Add a line' | tr }}</button>
          <button type="button" class="primary" *ngIf="$any(b).eventId" [disabled]="saving" (click)="saveSchedule($any(b))">{{ 'Save into my event' | tr }}</button>
          <p class="hint" *ngIf="!$any(b).eventId">{{ 'Choose one of your events in the form to save this schedule into it.' | tr }}</p>
          <p class="hint" role="status" *ngIf="saveMessage">{{ saveMessage | tr }}</p>
        </div>
        <app-ai-cart-plan *ngSwitchCase="'cart'" [block]="$any(b)"></app-ai-cart-plan>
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
      .hint { font-size: 12px; margin: var(--space-2) 0 0; }
      td input, td select { font: inherit; width: 100%; box-sizing: border-box; min-width: 70px; }
      button.primary { background: var(--primary); color: var(--surface); border-color: var(--primary); }
      .legend { font-size: 12px; color: var(--text-muted); margin: var(--space-2) 0 0; }
      .room { fill: var(--background); stroke: var(--primary); stroke-width: 0.08; }
      .stage { fill: var(--primary); }
      .screen { fill: var(--focus-ring); }
      .table, .seat { fill: var(--gold); }
      .aisle { fill: var(--surface); }
      .light { fill: var(--warning); }
      .speaker { fill: var(--text-muted); }
      .entrance { fill: var(--success); }
      textarea { width: 100%; box-sizing: border-box; font: inherit; padding: var(--space-2); border: 1px solid var(--input-border); border-radius: var(--radius-control); }
      button { margin-inline-end: var(--space-2); margin-top: var(--space-2); padding: var(--space-2) var(--space-4); border: 1px solid var(--input-border); border-radius: var(--radius-control); background: var(--surface); cursor: pointer; }
    `,
  ],
})
export class AiResultComponent {
  @Input({ required: true }) blocks: Block[] = [];
  copied = false;
  saving = false;
  saveMessage = '';
  private readonly ai = inject(AiService);

  /** The customer's click is the confirmation; the workspace re-reads the event and checks every line before saving. */
  async saveSchedule(block: Extract<Block, { kind: 'schedule' }>): Promise<void> {
    this.saving = true;
    this.saveMessage = '';
    try {
      const sorted = [...block.items].sort((a, b) => a.start.localeCompare(b.start));
      this.saveMessage = (await this.ai.saveEventSchedule(block.eventId, sorted)).message;
    } catch (e) {
      this.saveMessage = e instanceof Error ? e.message : 'The schedule was not saved.';
    } finally {
      this.saving = false;
    }
  }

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
