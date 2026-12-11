import type { CommentModel } from '../../models/comment.model';

/** AIF-26: longest team message. */
export const MAX_MESSAGE = 1000;

/** Messages oldest first; only published ones of this event. */
export function teamThread(rows: readonly CommentModel[], eventId: string): CommentModel[] {
  return rows.filter((c) => c.targetType === 'event' && c.targetId === eventId && c.status === 'published').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
