import { Component, InjectionToken, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { translate } from '../../../../core/i18n/i18n';
import { LanguageService } from '../../../../core/i18n/language.service';
import { SharedModule } from '../../../../shared/shared.module';
import { AdminAiReviewComponent } from '../../admin-ai-review.component';

export interface AdminContent {
  revision: string;
  pageText: { id: string; label: string; text: string }[];
}

/** The content owner supplies the storage and rejects saves from a stale revision. */
export const ADMIN_CONTENT = new InjectionToken<{
  load(): Promise<AdminContent>;
  save(draft: AdminContent): Promise<AdminContent>;
}>('Editable public page text');

const DRAFT_SECTIONS = [
  { id: 'home.hero.title', key: 'ui.home-hero-title-1', label: 'Home headline, first line' },
  { id: 'home.hero.title2', key: 'ui.home-hero-title-2', label: 'Home headline, second line' },
  { id: 'home.hero.description', key: 'ui.home-hero-copy', label: 'Home introduction' },
  { id: 'about.hero.title', key: 'about.title', label: 'About headline' },
  { id: 'about.hero.description', key: 'about.intro', label: 'About introduction' },
  { id: 'contact.hero.title', key: 'contact.title', label: 'Contact headline' },
  { id: 'contact.hero.description', key: 'contact.intro', label: 'Contact introduction' },
] as const;

@Component({
  selector: 'app-admin-content',
  standalone: true,
  imports: [SharedModule, AdminAiReviewComponent],
  templateUrl: './admin-content.component.html',
  styleUrls: ['../../admin-page.css', './admin-content.component.css'],
})
export class AdminContentComponent {
  private readonly source = inject(ADMIN_CONTENT, { optional: true });
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  readonly shared = this.source !== null;
  draft: AdminContent | null = null;
  busy = false;
  error = '';
  saved = false;

  get draftNotice(): string {
    return this.language.lang() === 'ar'
      ? 'المسودات محفوظة لهذا الحساب في هذا المتصفح فقط. نشر النصوص يحتاج ربط مخزن المحتوى المشترك.'
      : 'Drafts are saved for this account in this browser. Publishing requires shared content storage.';
  }

  get draftButton(): string {
    return this.language.lang() === 'ar' ? 'حفظ المسودة في المتصفح' : 'Save browser draft';
  }

  get draftSaved(): string {
    return this.language.lang() === 'ar' ? 'حُفظت المسودة في هذا المتصفح.' : 'Draft saved in this browser.';
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const content = this.source ? await this.source.load() : this.readBrowserDraft(this.draftKey());
      this.draft = structuredClone({ revision: content.revision, pageText: content.pageText });
      this.saved = false;
    } catch {
      this.error = 'Could not load page text. Try again.';
    } finally {
      this.busy = false;
    }
  }

  async save(draft: AdminContent): Promise<void> {
    if (this.busy) return;
    this.saved = false;
    const pageText = draft.pageText.map((block) => ({ ...block, text: block.text.trim() }));
    if (pageText.some(({ text }) => !text || text.length > 6000)) {
      this.error = 'Fill in each page text field with up to 6000 characters.';
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      const content = this.source
        ? await this.source.save({ revision: draft.revision, pageText })
        : this.saveBrowserDraft({ revision: draft.revision, pageText });
      this.draft = structuredClone({ revision: content.revision, pageText: content.pageText });
      this.saved = true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save page text. Your changes are still in the editor.';
    } finally {
      this.busy = false;
    }
  }

  private draftKey(): string {
    const user = this.auth.user();
    if (user?.role !== 'admin') throw new Error('Administrator access is required.');
    return `smartevent.admin-page-text-draft.v1.${user.id}`;
  }

  private readBrowserDraft(key: string): AdminContent {
    const raw = localStorage.getItem(key);
    const saved = raw ? JSON.parse(raw) as { revision: string; textById: Record<string, string> } : null;
    return {
      revision: saved?.revision ?? '',
      pageText: DRAFT_SECTIONS.flatMap((section) => (['en', 'ar'] as const).map((lang) => {
        const id = `${section.id}.${lang}`;
        const text = saved?.textById?.[id];
        return {
          id,
          label: `${section.label} · ${lang === 'ar' ? 'العربية' : 'English'}`,
          text: typeof text === 'string' ? text : translate(lang, section.key),
        };
      })),
    };
  }

  private saveBrowserDraft(draft: AdminContent): AdminContent {
    const key = this.draftKey();
    if (this.readBrowserDraft(key).revision !== draft.revision) {
      throw new Error(this.language.lang() === 'ar'
        ? 'تغيّرت المسودة في تبويب آخر. انسخي تعديلاتك قبل إعادة التحميل.'
        : 'The draft changed in another tab. Copy your edits before reloading.');
    }
    const revision = crypto.randomUUID();
    const textById = Object.fromEntries(draft.pageText.map(({ id, text }) => [id, text]));
    localStorage.setItem(key, JSON.stringify({ revision, textById }));
    return { ...draft, revision };
  }
}
