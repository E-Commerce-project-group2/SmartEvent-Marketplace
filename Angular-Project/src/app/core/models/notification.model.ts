import type { UserRole } from '../auth/auth.models';

export interface NotificationReference {
  type: 'event' | 'order' | 'rental' | 'booking' | 'product' | 'company' | 'user';
  refId: string;
}

export interface NotificationRecord {
  id: string;
  recipientUserId: string | null;
  recipientRole: UserRole | null;
  type: string;
  title: string;
  message: string;
  link: string;
  relatedRef: NotificationReference | null;
  contact: { subject: string; name: string; email: string } | null;
  isRead: boolean;
  createdAt: string;
}
