export interface EventVenue {
  mode: 'booked' | 'own' | 'undecided';
  bookingId: string | null;
  address: string;
  photoUrl?: string;
}

export interface EventBudgetAllocation {
  category: string;
  planned: number;
}

export interface EventBudget {
  total: number;
  currency: 'JOD';
  allocations: EventBudgetAllocation[];
}

export interface EventRequirementLink {
  type: 'rental' | 'order' | 'booking';
  refId: string;
}

export interface EventRequirement {
  id: string;
  label: string;
  category: string;
  quantity: number;
  status: 'open' | 'linked' | 'done';
  linked?: EventRequirementLink | null;
  notes: string;
}

export interface EventScheduleItem {
  id: string;
  start: string;
  end: string;
  title: string;
  speaker: string;
  kind: 'session' | 'break' | 'other';
}

export interface EventTask {
  id: string;
  title: string;
  assigneeUserId: string;
  dueDate: string;
  status: 'open' | 'done';
}

export interface EventTeamMember {
  userId: string;
  role: 'owner' | 'editor' | 'viewer';
  /** Display name saved at invitation time (AIF-26). Older members have none. */
  name?: string;
}

export interface EventModel {
  id: string;
  userId: string;
  name: string;
  type: 'Wedding' | 'Conference' | 'Exhibition' | 'Birthday' | 'Other';
  date: string;
  startTime: string;
  endTime: string;
  attendees: number;
  venue: EventVenue;
  description: string;
  budget: EventBudget;
  requirements: EventRequirement[];
  schedule: EventScheduleItem[];
  tasks: EventTask[];
  team: EventTeamMember[];
  status: 'planning' | 'confirmed' | 'completed' | 'cancelled';
  createdAt: string;
}
