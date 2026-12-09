# Comments MockAPI contract

Marwa owns the `comments` resource under `CMT-01`. Nada uses `CommentService` for comment threads, reactions and moderation. [Comments endpoint](https://6b184cd7024dcaf4a4c13d1d.mockapi.io/api/comments)

| Field | Type and values |
|---|---|
| `id` | String assigned by MockAPI. |
| `targetType` | `product` or `service`. |
| `targetId`, `userId` | String IDs of the target and comment author. |
| `authorName`, `authorRole`, `body` | Strings. |
| `parentId` | Null for a top-level comment, or the parent comment's string ID for a reply. |
| `reactions` | Object with `like` and `love` arrays of user IDs. |
| `status` | `published` or `hidden`. |
| `createdAt`, `editedAt` | ISO date-time strings. `editedAt` is null until the comment is edited. |

Use `getComments(targetType, targetId)` to load published comments for an exact target. Use `createComment` for both top-level comments and replies. `toggleReaction` adds or removes the user's ID from one reaction array. `setStatus` hides or restores a comment when the moderation screen has its record. Updates use PUT with the complete record.
