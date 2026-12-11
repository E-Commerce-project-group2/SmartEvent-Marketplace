import type { EventBudget, EventModel, EventTeamMember } from './models/event.model';

export function getEventRole(event: EventModel, userId: string): EventTeamMember['role'] | null {
  if (event.userId === userId) return 'owner';

  const role = event.team.find((member) => member.userId === userId)?.role;
  return role === 'editor' || role === 'viewer' ? role : null;
}

export const EVENT_TYPES: EventModel['type'][] = [
  'Wedding',
  'Conference',
  'Exhibition',
  'Birthday',
  'Other',
];

export const EVENT_BUDGET_CATEGORIES = [
  'Venue',
  'Catering',
  'Equipment',
  'Decoration',
  'Photography',
  'Services',
  'Transport',
];

export const EVENT_REQUIREMENT_TEMPLATES = [
  'Chairs',
  'Tables',
  'Screen',
  'Sound',
  'Stage',
  'Catering',
];

export function formatEventDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return year + '-' + month + '-' + day;
}

export function isValidEventDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function exceedsPlannedBudget(budget: EventBudget): boolean {
  const allocatedFils = budget.allocations.reduce(
    (total, allocation) => total + Math.round(allocation.planned * 1000),
    0,
  );

  return allocatedFils > Math.round(budget.total * 1000);
}

export function formatEventTime(time: string): string {
  const [hour, minute] = time.split(':');
  const hours = Number(hour);
  return Number.isInteger(hours) && minute
    ? `${hours % 12 || 12}:${minute} ${hours < 12 ? 'AM' : 'PM'}`
    : time;
}

export function isValidEventTimeRange(start: string, end: string): boolean {
  const timeFormat = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  return timeFormat.test(start) && timeFormat.test(end) && start < end;
}

export function isValidVenuePhotoUrl(value?: string): boolean {
  const url = value?.trim();
  if (!url) return true;
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)) return true;

  try {
    const photo = new URL(url);
    return (photo.protocol === 'https:' || photo.protocol === 'http:') && !!photo.hostname;
  } catch {
    return false;
  }
}
