import { Component, InjectionToken, inject } from '@angular/core';
import { SharedModule } from '../../../../shared/shared.module';

export interface AdminContent {
  revision: string;
  faq: { question: string; answer: string }[];
  pageText: { id: string; label: string; text: string }[];
}

/** The content owner supplies the storage and rejects saves from a stale revision. */
export const ADMIN_CONTENT = new InjectionToken<{
  load(): Promise<AdminContent>;
  save(draft: AdminContent): Promise<AdminContent>;
}>('Shared FAQ and public page content');

@Component({
  selector: 'app-admin-content',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './admin-content.component.html',
  styleUrls: ['../../admin-page.css', './admin-content.component.css'],
})
export class AdminContentComponent {
  private readonly source = inject(ADMIN_CONTENT, { optional: true });
  readonly connected = this.source !== null;
  draft: AdminContent | null = null;
  busy = false;
  error = '';
  saved = false;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    if (!this.source || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const content = await this.source.load();
      this.draft = structuredClone(content);
      this.saved = false;
    } catch {
      this.error = 'Could not load public content. Try again.';
    } finally {
      this.busy = false;
    }
  }

  async save(draft: AdminContent): Promise<void> {
    if (!this.source || this.busy) return;
    this.saved = false;
    const faq = draft.faq.map(({ question, answer }) => ({ question: question.trim(), answer: answer.trim() }));
    const pageText = draft.pageText.map((block) => ({ ...block, text: block.text.trim() }));
    if (faq.some(({ question, answer }) => !question || question.length > 200 || !answer || answer.length > 3000) ||
        pageText.some(({ text }) => !text || text.length > 6000)) {
      this.error = 'Fill in each question, answer and page text within the displayed limits.';
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      const content = await this.source.save({ revision: draft.revision, faq, pageText });
      this.draft = structuredClone(content);
      this.saved = true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save content. Your changes are still in the editor.';
    } finally {
      this.busy = false;
    }
  }
}
