import type { EventModel, EventTask, EventTeamMember } from '../../models/event.model';

/**
 * AIF-25 / AIF-26: pure rules for the event team and its tasks. No HTTP, so they are easy to test.
 * These checks run in the browser only; MockAPI does not enforce them (not server-side security).
 */
export const MAX_TEAM = 20;
export const MAX_TASKS = 100;
export const MAX_TASK_TITLE = 120;

export type InviteRole = 'editor' | 'viewer';

/** Who is in the event: the owner first, then the invited members. */
export function everyone(event: EventModel): { userId: string; role: EventTeamMember['role']; name: string }[] {
  const owner = event.team.find((m) => m.userId === event.userId);
  const rest = event.team.filter((m) => m.userId !== event.userId && (m.role === 'editor' || m.role === 'viewer'));
  return [
    { userId: event.userId, role: 'owner', name: owner?.name || 'Event owner' },
    ...rest.map((m) => ({ userId: m.userId, role: m.role, name: m.name || 'Team member' })),
  ];
}

/** Adds a person. Only the owner may invite; the owner and existing members cannot be added twice. */
export function addMember(event: EventModel, actorId: string, person: { id: string; name: string }, role: InviteRole): EventTeamMember[] {
  if (actorId !== event.userId) throw new Error('Only the event owner can invite people.');
  if (role !== 'editor' && role !== 'viewer') throw new Error('Choose Editor or Viewer.');
  if (person.id === event.userId || event.team.some((m) => m.userId === person.id)) throw new Error('This person is already in the event team.');
  if (event.team.filter((m) => m.userId !== event.userId).length >= MAX_TEAM) throw new Error(`An event team can have up to ${MAX_TEAM} people.`);
  return [...event.team, { userId: person.id, role, name: person.name.trim().slice(0, 80) }];
}

export function changeRole(event: EventModel, actorId: string, userId: string, role: InviteRole): EventTeamMember[] {
  if (actorId !== event.userId) throw new Error('Only the event owner can change roles.');
  if (userId === event.userId) throw new Error('The owner role cannot be changed.');
  if (role !== 'editor' && role !== 'viewer') throw new Error('Choose Editor or Viewer.');
  if (!event.team.some((m) => m.userId === userId)) throw new Error('This person is not in the event team.');
  return event.team.map((m) => (m.userId === userId ? { ...m, role } : m));
}

/** Removes a person and unassigns their open tasks (the tasks stay, without an assignee). */
export function removeMember(event: EventModel, actorId: string, userId: string): { team: EventTeamMember[]; tasks: EventTask[] } {
  if (actorId !== event.userId) throw new Error('Only the event owner can remove people.');
  if (userId === event.userId) throw new Error('The owner cannot be removed.');
  return {
    team: event.team.filter((m) => m.userId !== userId),
    tasks: (event.tasks ?? []).map((t) => (t.assigneeUserId === userId && t.status === 'open' ? { ...t, assigneeUserId: '' } : t)),
  };
}

export function canManageTasks(role: EventTeamMember['role'] | null): boolean {
  return role === 'owner' || role === 'editor';
}

/** Owners and editors tick any task; a viewer may tick only a task assigned to them. */
export function canTickTask(role: EventTeamMember['role'] | null, userId: string, task: EventTask): boolean {
  return canManageTasks(role) || (role === 'viewer' && task.assigneeUserId === userId);
}

/** Problem with a task draft, or '' when it is fine. The assignee must be in the team (or empty). */
export function taskProblem(event: EventModel, draft: { title: string; assigneeUserId: string; dueDate: string }): string {
  const title = draft.title.trim();
  if (!title) return 'Enter what needs to be done.';
  if (title.length > MAX_TASK_TITLE) return `Keep the task under ${MAX_TASK_TITLE} characters.`;
  if (draft.assigneeUserId && !everyone(event).some((m) => m.userId === draft.assigneeUserId)) return 'Choose someone from the event team.';
  if (draft.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate)) return 'Choose a valid due date.';
  if ((event.tasks ?? []).length >= MAX_TASKS) return `An event can have up to ${MAX_TASKS} tasks.`;
  return '';
}

/** Done, open, overdue and percent done (null when there is no task). `today` is YYYY-MM-DD. */
export function taskProgress(tasks: readonly EventTask[], today: string): { total: number; done: number; overdue: number; pct: number | null } {
  const done = tasks.filter((t) => t.status === 'done').length;
  const overdue = tasks.filter((t) => t.status === 'open' && !!t.dueDate && t.dueDate < today).length;
  return { total: tasks.length, done, overdue, pct: tasks.length ? Math.round((done / tasks.length) * 100) : null };
}

/** Open tasks first by due date (no date last), then done tasks. */
export function sortTasks(tasks: readonly EventTask[]): EventTask[] {
  const key = (t: EventTask) => `${t.status === 'done' ? 1 : 0}${t.dueDate || '9999-99-99'}`;
  return [...tasks].sort((a, b) => key(a).localeCompare(key(b)));
}
