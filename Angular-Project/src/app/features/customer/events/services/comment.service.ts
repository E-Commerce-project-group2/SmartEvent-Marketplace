import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import type { CommentModel, CommentReaction, CommentStatus, CommentTarget } from '../models/comment.model';
import { COMMENT_REACTIONS, isCommentVoice } from '../models/comment.model';

@Injectable({ providedIn: 'root' })
export class CommentService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://6b184cd7024dcaf4a4c13d1d.mockapi.io/api/comments';

  getComments(targetType: CommentTarget, targetId: string): Observable<CommentModel[]> {
    return this.http.get<CommentModel[]>(this.apiUrl).pipe(
      map((comments) => comments.filter((comment) =>
        comment.targetType === targetType && comment.targetId === targetId && comment.status === 'published')),
    );
  }

  getComment(id: string): Observable<CommentModel> {
    return this.http.get<CommentModel>(this.apiUrl + '/' + encodeURIComponent(id));
  }

  createComment(comment: Omit<CommentModel, 'id'>): Observable<CommentModel> {
    if (!this.isValidComment(comment)) {
      return throwError(() => new Error('Enter a comment and select a valid product or service.'));
    }

    return this.http.post<CommentModel>(this.apiUrl, { ...comment, body: comment.body.trim() });
  }

  updateComment(comment: CommentModel): Observable<CommentModel> {
    if (!comment.id.trim() || !this.isValidComment(comment) || comment.parentId === comment.id) {
      return throwError(() => new Error('The comment details are invalid.'));
    }

    return this.http.put<CommentModel>(this.apiUrl + '/' + encodeURIComponent(comment.id), {
      ...comment,
      body: comment.body.trim(),
    });
  }

  deleteComment(id: string): Observable<CommentModel> {
    return this.http.delete<CommentModel>(this.apiUrl + '/' + encodeURIComponent(id));
  }

  setReaction(comment: CommentModel, reaction: CommentReaction | null, userId: string): Observable<CommentModel> {
    if (!userId.trim() || (reaction !== null && !COMMENT_REACTIONS.includes(reaction))) {
      return throwError(() => new Error('Select a valid reaction and sign in before reacting.'));
    }

    const reactions = { ...comment.reactions, like: comment.reactions?.like ?? [], love: comment.reactions?.love ?? [] };
    for (const type of COMMENT_REACTIONS) {
      const users = reactions[type] ?? [];
      if (type === reaction) reactions[type] = [...users.filter(id => id !== userId), userId];
      else if (users.includes(userId)) reactions[type] = users.filter(id => id !== userId);
    }
    return this.http.put<CommentModel>(this.apiUrl + '/' + encodeURIComponent(comment.id), { reactions });
  }

  setStatus(comment: CommentModel, status: CommentStatus): Observable<CommentModel> {
    return this.updateComment({ ...comment, status });
  }

  private isValidComment(comment: Omit<CommentModel, 'id'>): boolean {
    return (comment.targetType === 'product' || comment.targetType === 'service' || comment.targetType === 'event') &&
      !!comment.targetId.trim() && !!comment.userId.trim() && !!comment.authorName.trim() &&
      !!comment.authorRole.trim() && (!!comment.body.trim() || isCommentVoice(comment.voice)) &&
      (comment.voice == null || (comment.targetType !== 'event' && isCommentVoice(comment.voice))) &&
      (comment.parentId === null || !!comment.parentId.trim()) &&
      Array.isArray(comment.reactions?.like) && Array.isArray(comment.reactions?.love) &&
      COMMENT_REACTIONS.every(type => {
        const users = comment.reactions[type];
        return users === undefined || (Array.isArray(users) && users.every(id => typeof id === 'string' && !!id.trim()));
      }) &&
      (comment.status === 'published' || comment.status === 'hidden') &&
      Number.isFinite(Date.parse(comment.createdAt)) &&
      (comment.editedAt === null || Number.isFinite(Date.parse(comment.editedAt)));
  }
}
