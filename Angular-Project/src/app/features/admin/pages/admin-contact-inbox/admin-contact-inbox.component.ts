import type { AdminReviewSource } from '../../admin-ai-review.component';
import { Component, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import type { ContactMessage } from '../../../../core/models/contact-message.model';
import { LanguageService } from '../../../../core/i18n/language.service';
import { ContactService } from '../../../../core/services/contact.service';
import { AdminRecords } from '../../admin-records';
import { triage } from '../../../../core/integration/support-triage';
import type { TriagePriority, TriageTopic } from '../../../../core/integration/support-triage';

@Component({
  selector: 'app-admin-contact-inbox',
  standalone: false,
  templateUrl: './admin-contact-inbox.component.html',
  styleUrls: ['../../admin-page.css'],
})
export class AdminContactInboxComponent {
  private readonly contact = inject(ContactService);
  private readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  readonly records = new AdminRecords<ContactMessage>();
  handledSubject: string | null = null;
  filter = 'all';
  topic: TriageTopic | 'all' = 'all';
  readonly topics: TriageTopic[] = ['payment', 'order', 'delivery', 'account', 'complaint', 'other'];

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.contact.list());
  }

  /** Suggested topic and priority (DFD AD45): keyword rules only, the admin decides. */
  triageOf(row: ContactMessage): { topic: TriageTopic; priority: TriagePriority } {
    return triage(row.subject, row.message);
  }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((message) => ({
      ref: message.id, facts: { createdAt: message.createdAt, handled: !!message.handledByUserId },
    }));
  }

  get visible(): ContactMessage[] {
    return this.records.rows
      .filter((row) => this.filter === 'all' || Boolean(row.handledByUserId) === (this.filter === 'handled'))
      .filter((row) => this.topic === 'all' || this.triageOf(row).topic === this.topic);
  }

  async markHandled(row: ContactMessage): Promise<void> {
    const admin = this.auth.user();
    if (admin?.role !== 'admin' || row.handledByUserId) return;
    if (await this.records.save(() => this.contact.markHandled(row.id, admin.id))) {
      this.handledSubject = row.subject;
    }
  }
}
