import { inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { ENSEMBLE_COMMENTS } from '../../../../members/nada/team-integrations';
import type { CommentTarget, ThreadComment } from '../../../../members/nada/team-integrations';
import type { CommentModel } from '../models/comment.model';
import { CommentService } from './comment.service';

function toThreadComment(comment: CommentModel, userId?: string): ThreadComment {
  return {
    id: comment.id,
    parentId: comment.parentId,
    authorName: comment.authorName,
    body: comment.body,
    likes: comment.reactions.like.length,
    liked: userId !== undefined && comment.reactions.like.includes(userId),
  };
}

export const MARWA_COMMENT_THREAD_PROVIDER = {
  provide: ENSEMBLE_COMMENTS,
  useFactory: () => {
    const comments = inject(CommentService);
    const auth = inject(AuthService);

    return {
      async list(target: CommentTarget): Promise<ThreadComment[]> {
        const rows = await firstValueFrom(comments.getComments(target.type, target.id));
        return rows.map((comment) => toThreadComment(comment, auth.user()?.id));
      },
      async post(target: CommentTarget, body: string, parentId: string | null): Promise<ThreadComment> {
        const user = auth.user();
        if (!user) throw new Error('Sign in to post a comment.');

        if (parentId !== null) {
          const parent = await firstValueFrom(comments.getComment(parentId));
          if (parent.status !== 'published' || parent.targetId !== target.id || parent.targetType !== target.type) {
            throw new Error('This comment is unavailable for replies.');
          }
        }

        const saved = await firstValueFrom(comments.createComment({
          targetId: target.id,
          targetType: target.type,
          userId: user.id,
          authorName: user.name,
          authorRole: user.role,
          body,
          parentId,
          reactions: { like: [], love: [] },
          status: 'published',
          createdAt: new Date().toISOString(),
          editedAt: null,
        }));
        return toThreadComment(saved, user.id);
      },
      async setLiked(id: string, liked: boolean): Promise<ThreadComment> {
        const user = auth.user();
        if (!user) throw new Error('Sign in to react to a comment.');

        const comment = await firstValueFrom(comments.getComment(id));
        if (comment.status !== 'published') throw new Error('This comment is unavailable.');
        if (comment.reactions.like.includes(user.id) === liked) return toThreadComment(comment, user.id);

        const saved = await firstValueFrom(comments.toggleReaction(comment, 'like', user.id));
        return toThreadComment(saved, user.id);
      },
    };
  },
};
