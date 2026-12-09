import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { faqRecordsToEntries, faqTextProblem, faqToKnowledgeMarkdown } from './faq-knowledge';
import type { FaqRecord, FaqStatus, FaqText } from './faq-knowledge';
import { FaqService } from './faq.service';

interface KnowledgeDoc { file: string; headings: string[]; characters: number; error: string }

/**
 * Admin AI knowledge & policy review (DFD AD51). Read-only list of the public knowledge files the assistant retrieves from
 * (public/ai/knowledge), with their section headings, plus an FAQ preview: entries typed here are only checked and shown as the
 * knowledge text it becomes. Decision 18: FAQ entries are managed here (draft, publish, archive, versions) in the FAQ store (FaqService).
 * Changing a knowledge file is a code change reviewed by the team, not an admin action.
 */
@Component({
  selector: 'app-admin-ai-knowledge',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.ak-title' | t" [description]="'ui.ak-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    <article class="card card-body" *ngFor="let d of docs">
      <h3>{{ d.file }} <span class="text-muted">· {{ d.characters }} {{ 'ui.ak-chars' | t }}</span></h3>
      <p *ngIf="d.error" class="error">{{ d.error | tr }}</p>
      <ul><li *ngFor="let h of d.headings">{{ h }}</li></ul>
    </article>

    <h2>{{ 'ui.ak-faq' | t }}</h2>
    <p *ngIf="!faqs.configured" class="text-muted" role="status">{{ 'ui.faq-not-configured' | t }}</p>
    <ng-container *ngIf="faqs.configured">
      <p *ngIf="faqError" class="error" role="alert">{{ faqError | tr }}</p>
      <form class="card card-body" (submit)="$event.preventDefault()">
        <h3>{{ (editing ? 'ui.faq-edit' : 'ui.ak-add') | t }} <span *ngIf="editing" class="text-muted">· v{{ editing.version }} · {{ ('ui.faq-status-' + editing.status) | t }}</span></h3>
        <label>{{ 'ui.faq-question-en' | t }} <input class="form-control" name="qe" [(ngModel)]="text.questionEn" maxlength="200" /></label>
        <label>{{ 'ui.faq-answer-en' | t }} <textarea class="form-control" rows="3" name="ae" [(ngModel)]="text.answerEn" maxlength="2000"></textarea></label>
        <label>{{ 'ui.faq-question-ar' | t }} <input class="form-control" dir="rtl" name="qa" [(ngModel)]="text.questionAr" maxlength="200" /></label>
        <label>{{ 'ui.faq-answer-ar' | t }} <textarea class="form-control" dir="rtl" rows="3" name="aa" [(ngModel)]="text.answerAr" maxlength="2000"></textarea></label>
        <p class="error" *ngIf="textProblem()">{{ textProblem() | tr }}</p>
        <div class="actions">
          <button type="button" class="btn btn-secondary" [disabled]="busy || !!textProblem()" (click)="save('draft')">{{ 'ui.faq-save-draft' | t }}</button>
          <button type="button" class="btn btn-primary" [disabled]="busy || !!textProblem() || editing?.status === 'archived'" (click)="save('published')">{{ 'ui.faq-publish' | t }}</button>
          <button type="button" class="btn" *ngIf="editing && editing.status !== 'archived'" [disabled]="busy" (click)="save('archived')">{{ 'ui.faq-archive' | t }}</button>
          <button type="button" class="btn" *ngIf="editing" (click)="startNew()">{{ 'common.cancel' | t }}</button>
        </div>
      </form>
      <article class="card card-body" *ngFor="let r of records">
        <h3>{{ r.questionEn }} <span class="text-muted">· v{{ r.version }} · {{ ('ui.faq-status-' + r.status) | t }} · {{ r.updatedAt | date:'medium' }}</span></h3>
        <p dir="rtl">{{ r.questionAr }}</p>
        <button type="button" class="btn btn-secondary" (click)="edit(r)">{{ 'ui.faq-edit' | t }}</button>
        <details><summary>{{ 'ui.faq-history' | t }} ({{ r.versions.length }})</summary>
          <ul><li *ngFor="let v of r.versions">v{{ v.version }} · {{ ('ui.faq-status-' + v.status) | t }} · {{ v.at | date:'medium' }} · {{ v.questionEn }}</li></ul>
        </details>
      </article>
    </ng-container>
    <h3>{{ 'ui.ak-preview' | t }}</h3>
    <pre class="card card-body" dir="auto">{{ preview() || ('ui.ak-empty' | t) }}</pre>
  `,
})
export class AdminAiKnowledgeComponent implements OnInit {
  docs: KnowledgeDoc[] = [];
  loading = false;
  error = '';

  ngOnInit(): void {
    void this.load();
    void this.loadFaq();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const res = await fetch('ai/knowledge/index.json');
      if (!res.ok) throw new Error('The knowledge index could not be read.');
      const files = (await res.json()) as string[];
      this.docs = await Promise.all(files.map(async (file) => {
        try {
          const r = await fetch(`ai/knowledge/${file}`);
          if (!r.ok) throw new Error('missing');
          const text = await r.text();
          return { file, characters: text.length, headings: text.split('\n').filter((l) => /^#{1,3} /.test(l)).map((l) => l.replace(/^#+ /, '')), error: '' };
        } catch {
          return { file, characters: 0, headings: [], error: 'This file could not be read.' };
        }
      }));
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The knowledge index could not be read.';
    } finally {
      this.loading = false;
    }
  }

  readonly faqs = inject(FaqService);
  records: FaqRecord[] = [];
  editing: FaqRecord | null = null;
  text: FaqText = { questionEn: '', answerEn: '', questionAr: '', answerAr: '' };
  busy = false;
  faqError = '';

  async loadFaq(): Promise<void> {
    if (!this.faqs.configured) return;
    try {
      this.records = await this.faqs.all();
    } catch (e) {
      this.faqError = e instanceof Error ? e.message : 'The FAQ could not be loaded. Please try again.';
    }
  }

  startNew(): void {
    this.editing = null;
    this.text = { questionEn: '', answerEn: '', questionAr: '', answerAr: '' };
  }

  edit(r: FaqRecord): void {
    this.editing = r;
    this.text = { questionEn: r.questionEn, answerEn: r.answerEn, questionAr: r.questionAr, answerAr: r.answerAr };
  }

  textProblem(): string {
    return Object.values(this.text).some((v) => v) ? faqTextProblem(this.text) : '';
  }

  async save(to: FaqStatus): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.faqError = '';
    try {
      await this.faqs.save(this.editing, this.text, to);
      this.startNew();
      await this.loadFaq();
    } catch (e) {
      this.faqError = e instanceof Error ? e.message : 'The question could not be saved. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  /** What the assistant receives: published entries only. */
  preview(): string {
    return faqToKnowledgeMarkdown(faqRecordsToEntries(this.records.filter((r) => r.status === 'published')));
  }
}
