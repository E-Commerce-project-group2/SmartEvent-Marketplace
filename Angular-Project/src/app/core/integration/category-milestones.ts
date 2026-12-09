import type { ServiceCategorySlug } from '../auth/authorization.models';

/**
 * Category-specific steps of a confirmed service booking (DFD SP23–SP56). All eight categories share one booking flow
 * (request → confirm → execution → completion); these milestones add the steps that differ per category. They are a progress record:
 * no money moves and the booking status does not change. Stored as an optional `milestones` list on the booking (Dana's resource).
 * The step list is a proposal from the DFD; the team can change it here in one place.
 */
export interface MilestoneDef { code: string; label: string; by: 'provider' | 'customer'; needsNote?: boolean; dfd: string }
export interface MilestoneRecord { code: string; doneAt: string; byUserId: string; note: string }

export const CATEGORY_MILESTONES: Partial<Record<ServiceCategorySlug, MilestoneDef[]>> = {
  'venue-space-booking': [
    { code: 'layout-agreed', label: 'Layout agreed with the customer', by: 'provider', dfd: 'SP23' },
    { code: 'venue-ready', label: 'Venue ready (readiness check done)', by: 'provider', dfd: 'SP25' },
  ],
  'food-catering': [
    { code: 'capacity-reserved', label: 'Production capacity reserved', by: 'provider', dfd: 'SP29' },
    { code: 'food-dispatched', label: 'Food dispatched to the venue', by: 'provider', dfd: 'SP30' },
  ],
  'event-planning': [
    { code: 'schedule-shared', label: 'Event schedule shared with the customer', by: 'provider', dfd: 'SP34' },
    { code: 'vendors-coordinated', label: 'Vendors coordinated', by: 'provider', needsNote: true, dfd: 'SP35' },
  ],
  'decoration-design': [
    { code: 'concept-shared', label: 'Design concept shared', by: 'provider', needsNote: true, dfd: 'SP38' },
    { code: 'concept-accepted', label: 'Design concept accepted', by: 'customer', dfd: 'SP41' },
    { code: 'materials-reserved', label: 'Materials and team reserved', by: 'provider', dfd: 'SP39' },
    { code: 'setup-done', label: 'Setup done', by: 'provider', dfd: 'SP40' },
    { code: 'dismantled', label: 'Dismantled', by: 'provider', dfd: 'SP40' },
  ],
  'photography-media': [
    { code: 'coverage-plan', label: 'Coverage plan agreed', by: 'provider', needsNote: true, dfd: 'SP44' },
    { code: 'crew-assigned', label: 'Crew assigned', by: 'provider', dfd: 'SP43' },
    { code: 'media-delivered', label: 'Media delivered (link in the note)', by: 'provider', needsNote: true, dfd: 'SP45' },
  ],
  'sound-lighting-technical': [
    { code: 'requirements-confirmed', label: 'Technical requirements confirmed', by: 'provider', needsNote: true, dfd: 'SP48' },
    { code: 'resources-held', label: 'Equipment and crew held for the date', by: 'provider', dfd: 'SP49' },
    { code: 'installed-tested', label: 'Installed and tested', by: 'provider', dfd: 'SP50' },
    { code: 'dismantled', label: 'Dismantled', by: 'provider', dfd: 'SP51' },
  ],
  'transport-delivery-setup': [
    { code: 'site-checked', label: 'Site feasibility checked', by: 'provider', needsNote: true, dfd: 'SP53' },
    { code: 'crew-scheduled', label: 'Crew and setup schedule set', by: 'provider', dfd: 'SP54' },
    { code: 'assembled', label: 'Assembled on site', by: 'provider', dfd: 'SP55' },
    { code: 'handed-to-delivery', label: 'Handed to the delivery partner', by: 'provider', dfd: 'SP56' },
    { code: 'dismantled', label: 'Dismantled', by: 'provider', dfd: 'SP55' },
  ],
};

export function milestonesFor(slug: string | null | undefined): MilestoneDef[] {
  return (slug && CATEGORY_MILESTONES[slug as ServiceCategorySlug]) || [];
}

export function readMilestones(v: unknown): MilestoneRecord[] {
  return Array.isArray(v)
    ? v.filter((m): m is MilestoneRecord => !!m && typeof m.code === 'string' && typeof m.doneAt === 'string').map((m) => ({ code: m.code, doneAt: m.doneAt, byUserId: String(m.byUserId ?? ''), note: String(m.note ?? '') }))
    : [];
}

/** The next step that can be marked, or null when all are done. Steps are done in order. */
export function nextMilestone(slug: string | null | undefined, done: readonly MilestoneRecord[]): MilestoneDef | null {
  return milestonesFor(slug).find((d) => !done.some((m) => m.code === d.code)) ?? null;
}

/** Returns the new milestone list after marking `code`, or throws with the reason. */
export function completeMilestone(
  booking: { status: string; milestones?: unknown },
  slug: string | null | undefined, code: string, actor: 'provider' | 'customer', userId: string, note: string, now = new Date(),
): MilestoneRecord[] {
  if (booking.status !== 'confirmed') throw new Error('Steps can be recorded only for a confirmed booking.');
  const done = readMilestones(booking.milestones);
  const next = nextMilestone(slug, done);
  if (!next) throw new Error('All steps are already recorded.');
  if (next.code !== code) throw new Error('Record the steps in order. Refresh to see the current step.');
  if (next.by !== actor) throw new Error(actor === 'provider' ? 'The customer records this step.' : 'The provider records this step.');
  const text = note.trim();
  if (next.needsNote && !text) throw new Error('Add a short note for this step.');
  if (text.length > 300) throw new Error('The note can be at most 300 characters.');
  return [...done, { code, doneAt: now.toISOString(), byUserId: userId, note: text }];
}
