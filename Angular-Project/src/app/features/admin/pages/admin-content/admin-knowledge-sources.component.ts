import { Component, inject } from '@angular/core';
import { LanguageService } from '../../../../core/i18n/language.service';
import { SharedModule } from '../../../../shared/shared.module';

@Component({
  selector: 'app-admin-knowledge-sources',
  standalone: true,
  imports: [SharedModule],
  styleUrls: ['../../admin-page.css'],
  template: `
    <app-page-header [title]="'ui.ak-title' | t"></app-page-header>
    <p class="notice" *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="error" *ngIf="error" role="alert">{{ error }}
      <button type="button" class="btn btn-secondary" (click)="load()">{{ 'ui.retry' | t }}</button>
    </p>
    <div class="record" *ngIf="!loading && !error">
      <h2>{{ 'ui.source' | t }}</h2>
      <ul>
        <li *ngFor="let file of files">
          <a [href]="'ai/knowledge/' + file" target="_blank" rel="noopener">{{ file }}</a>
        </li>
      </ul>
    </div>
  `,
})
export class AdminKnowledgeSourcesComponent {
  private readonly language = inject(LanguageService);

  files: string[] = [];
  loading = true;
  failed = false;

  get error(): string {
    if (!this.failed) return '';
    return this.language.lang() === 'ar'
      ? 'تعذّر تحميل مصادر المعرفة.'
      : 'Could not load the knowledge sources.';
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.failed = false;
    try {
      const response = await fetch('ai/knowledge/index.json');
      if (!response.ok) throw new Error('Knowledge index unavailable');
      const result: unknown = await response.json();
      if (!Array.isArray(result)) throw new Error('Invalid knowledge index');
      this.files = result.filter((file): file is string => typeof file === 'string' && /^[a-z\d-]+\.md$/i.test(file));
      this.failed = !this.files.length;
    } catch {
      this.failed = true;
    } finally {
      this.loading = false;
    }
  }
}
