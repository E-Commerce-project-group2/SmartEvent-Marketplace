import type { ContactDraft } from '../../members/nada/team-integrations';

export interface ContactMessage extends ContactDraft {
  id: string;
  userId?: string | null;
  createdAt?: string;
  handledByUserId?: string | null;
  handledAt?: string | null;
}
