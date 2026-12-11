import { inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { ENSEMBLE_COMMENTS } from '../../../../members/nada/team-integrations';
import type { CommentTarget, ThreadComment } from '../../../../members/nada/team-integrations';
import { COMMENT_REACTIONS, isCommentVoice } from '../models/comment.model';
import type { CommentModel, CommentReaction } from '../models/comment.model';
import { CommentService } from './comment.service';

function toThreadComment(comment: CommentModel, userId?: string): ThreadComment {
  return {
    id: comment.id,
    parentId: comment.parentId,
    authorName: comment.authorName,
    createdAt: comment.createdAt,
    body: comment.body,
    voice: isCommentVoice(comment.voice) ? comment.voice : undefined,
    ownedByViewer: userId !== undefined && comment.userId === userId,
    reactionCounts: COMMENT_REACTIONS.map(type => ({ type, count: comment.reactions?.[type]?.length ?? 0 }))
      .filter(reaction => reaction.count > 0),
    viewerReaction: userId === undefined ? null :
      COMMENT_REACTIONS.find(type => comment.reactions?.[type]?.includes(userId)) ?? null,
  };
}

export const MARWA_COMMENT_THREAD_PROVIDER = {
  provide: ENSEMBLE_COMMENTS,
  useFactory: () => {
    const comments = inject(CommentService);
    const auth = inject(AuthService);

    async function ownedComment(target: CommentTarget, id: string): Promise<CommentModel> {
      const userId = auth.user()?.id;
      if (!userId) throw new Error('Sign in to manage your comment.');
      const comment = await firstValueFrom(comments.getComment(id));
      if (auth.user()?.id !== userId || comment.userId !== userId ||
          comment.targetType !== target.type || comment.targetId !== target.id || comment.status !== 'published') {
        throw new Error('You can only manage your own published comments.');
      }
      return comment;
    }

    return {
      async list(target: CommentTarget): Promise<ThreadComment[]> {
        const rows = await firstValueFrom(comments.getComments(target.type, target.id));
        return rows.map((comment) => toThreadComment(comment, auth.user()?.id));
      },
      async post(target: CommentTarget, body: string, parentId: string | null, voice?: string): Promise<ThreadComment> {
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
          ...(voice ? { voice } : {}),
          parentId,
          reactions: { like: [], love: [] },
          status: 'published',
          createdAt: new Date().toISOString(),
          editedAt: null,
        }));
        return toThreadComment(saved, user.id);
      },
      async edit(target: CommentTarget, id: string, body: string, removeVoice = false): Promise<ThreadComment> {
        const text = body.trim();
        const comment = await ownedComment(target, id);
        const voice = removeVoice ? null : comment.voice;
        if ((!text && !isCommentVoice(voice)) || text.length > 2000) throw new Error('Enter a comment of up to 2000 characters.');
        const saved = await firstValueFrom(comments.updateComment({ ...comment, body: text, voice, editedAt: new Date().toISOString() }));
        return toThreadComment(saved, auth.user()?.id);
      },
      async remove(target: CommentTarget, id: string): Promise<void> {
        const comment = await ownedComment(target, id);
        await firstValueFrom(comments.deleteComment(comment.id));
      },
      async setReaction(target: CommentTarget, id: string, reaction: CommentReaction | null): Promise<ThreadComment> {
        const user = auth.user();
        if (!user) throw new Error('Sign in to react to a comment.');

        const comment = await firstValueFrom(comments.getComment(id));
        if (comment.status !== 'published' || comment.targetType !== target.type ||
            comment.targetId !== target.id || auth.user()?.id !== user.id) {
          throw new Error('This comment is unavailable.');
        }

        const saved = await firstValueFrom(comments.setReaction(comment, reaction, user.id));
        return toThreadComment(saved, user.id);
      },
    };
  },
};
