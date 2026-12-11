/** 'event' (AIF-26): messages of an event's team, shown only inside Event Details to the event's team members. */
export type CommentTarget = 'product' | 'service' | 'event';
export type CommentReaction = 'like' | 'love';
export type CommentStatus = 'published' | 'hidden';

export interface CommentModel {
  id: string;
  targetType: CommentTarget;
  targetId: string;
  userId: string;
  authorName: string;
  authorRole: string;
  parentId: string | null;
  body: string;
  reactions: {
    like: string[];
    love: string[];
  };
  status: CommentStatus;
  createdAt: string;
  editedAt: string | null;
}
