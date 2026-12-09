import { Component, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import type { ContactMessage } from '../../../../core/models/contact-message.model';
import { ContactService } from '../../../../core/services/contact.service';
import { AdminRecords } from '../../admin-records';

@Component({
  selector: 'app-admin-contact-inbox',
  standalone: false,
  templateUrl: './admin-contact-inbox.component.html',
  styleUrls: ['../../admin-page.css'],
})
export class AdminContactInboxComponent {
  private readonly contact = inject(ContactService);
  private readonly auth = inject(AuthService);
  readonly records = new AdminRecords<ContactMessage>();
  filter = 'unhandled';

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.contact.list());
  }

  get visible(): ContactMessage[] {
    return this.records.rows.filter((row) => this.filter === 'all' ||
      Boolean(row.handledByUserId) === (this.filter === 'handled'));
  }

  markHandled(row: ContactMessage): void {
    const admin = this.auth.user();
    if (admin?.role === 'admin' && !row.handledByUserId) {
      void this.records.save(() => this.contact.markHandled(row.id, admin.id));
    }
  }
}
