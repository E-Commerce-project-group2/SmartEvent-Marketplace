import { Injectable, inject } from '@angular/core';
import type { ContactDraft } from '../../members/nada/team-integrations';
import { AuthService } from '../auth/auth.service';
import { NotificationService } from '../data/notification.service';
import type { ContactMessage } from '../models/contact-message.model';
import { SARA_MOCK_API } from './sara-mock-api';

const RESOURCE = 'contactMessages';

@Injectable({ providedIn: 'root' })
export class ContactService {
  private readonly api = inject(SARA_MOCK_API);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);

  async send(draft: ContactDraft): Promise<ContactMessage> {
    const fields = {
      name: draft.name.trim(),
      email: draft.email.trim(),
      subject: draft.subject.trim(),
      message: draft.message.trim(),
    };
    if (!fields.name || !fields.subject || !fields.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
      throw new Error('Enter your name, a valid email, a subject and a message.');
    }
    if (fields.name.length > 100 || fields.email.length > 254 || fields.subject.length > 150 || fields.message.length > 3000) {
      throw new Error('The name, email, subject or message exceeds its length limit.');
    }
    const message = await this.api.create<ContactMessage>(RESOURCE, {
      ...fields,
      userId: this.auth.user()?.id ?? null,
      createdAt: new Date().toISOString(),
      handledByUserId: null,
      handledAt: null,
    });
    void this.notifications.notifyRole(
      'admin', 'contact_message', 'New contact message',
      'A new message is waiting in Contact Messages.', '/dashboard/admin/contact',
    ).catch(() => false);
    return message;
  }

  async list(): Promise<ContactMessage[]> {
    const messages = await this.api.list<ContactMessage>(RESOURCE);
    return messages.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }

  markHandled(id: string, adminUserId: string): Promise<ContactMessage> {
    return this.api.update(RESOURCE, id, {
      handledByUserId: adminUserId,
      handledAt: new Date().toISOString(),
    });
  }
}
