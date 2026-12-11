/** 'event' (AIF-26): messages of an event's team, shown only inside Event Details to the event's team members. */
export type CommentTarget = 'product' | 'service' | 'event';
export const COMMENT_REACTIONS = ['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry'] as const;
export type CommentReaction = typeof COMMENT_REACTIONS[number];
export type CommentStatus = 'published' | 'hidden';

export const COMMENT_VOICE_SECONDS = 30;
export const COMMENT_VOICE_MAX_BYTES = 128_000;

export function isCommentVoice(value: unknown): value is string {
  return typeof value === 'string' && value.length <= Math.ceil(COMMENT_VOICE_MAX_BYTES / 3) * 4 + 32 &&
    /^data:audio\/(?:webm|ogg|mp4);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export interface CommentModel {
  id: string;
  targetType: CommentTarget;
  targetId: string;
  userId: string;
  authorName: string;
  authorRole: string;
  parentId: string | null;
  body: string;
  voice?: string | null;
  reactions: Record<'like' | 'love', string[]> & Partial<Record<CommentReaction, string[]>>;
  status: CommentStatus;
  createdAt: string;
  editedAt: string | null;
}
