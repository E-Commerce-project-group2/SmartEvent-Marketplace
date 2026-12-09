import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { EVENT_REQUIREMENT_TEMPLATES, getEventRole } from '../../event.helpers';
import type { EventModel, EventRequirement, EventRequirementLink } from '../../models/event.model';
import { EVENT_LINKS_SOURCE } from '../../services/event-links';
import type { EventLinks } from '../../services/event-links';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-requirements',
  standalone: false,
  templateUrl: './event-requirements.component.html',
  styleUrls: ['./event-requirements.component.css'],
})
export class EventRequirementsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly eventService = inject(EventService);
  private readonly linksSource = inject(EVENT_LINKS_SOURCE, { optional: true });

  readonly templates = EVENT_REQUIREMENT_TEMPLATES;
  event: EventModel | null = null;
  requirements: EventRequirement[] = [];
  links: EventLinks | null = null;
  search = '';
  linkingId: string | null = null;
  linksError = '';
  loading = false;
  canEdit = false;
  saving = false;
  loadError = '';
  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.loadEvent();
  }

  loadEvent(): void {
    const user = this.auth.user();
    const id = this.route.snapshot.paramMap.get('id');
    this.loadError = '';

    if (!id || user?.role !== 'customer') {
      this.loadError = 'Event not found.';
      return;
    }

    this.loading = true;
    this.eventService.getEvent(id).subscribe({
      next: (event) => {
        this.loading = false;
        const role = getEventRole(event, user.id);
        if (!role) {
          this.loadError = 'Event not found.';
          return;
        }

        this.event = event;
        this.canEdit = role === 'owner' || role === 'editor';
        this.requirements = event.requirements.map((row) => ({ ...row }));
        this.loadLinks(event.id);
      },
      error: () => {
        this.loading = false;
        this.loadError = 'Could not load the event requirements.';
      },
    });
  }

  private loadLinks(eventId: string): void {
    this.linksSource?.getByEvent(eventId).subscribe({
      next: (links) => { this.links = links; },
      error: () => { this.linksError = 'Could not load linked records.'; },
    });
  }

  addRequirement(label = ''): void {
    this.requirements.push({
      id: crypto.randomUUID(),
      label,
      category: '',
      quantity: 1,
      status: 'open',
      linked: null,
      notes: '',
    });
    this.successMessage = '';
  }

  removeRequirement(id: string): void {
    this.requirements = this.requirements.filter((row) => row.id !== id);
    this.successMessage = '';
  }

  setDone(row: EventRequirement, done: boolean): void {
    row.status = done ? 'done' : row.linked ? 'linked' : 'open';
    this.successMessage = '';
  }

  startLink(row: EventRequirement): void {
    this.search = '';
    this.linkingId = row.id;
  }

  setLink(row: EventRequirement, type: EventRequirementLink['type'], refId: string): void {
    const records = type === 'order' ? this.links?.orders
      : type === 'rental' ? this.links?.rentals : this.links?.bookings;
    if (!records?.some((record) => record.id === refId)) return;

    row.linked = { type, refId };
    row.status = 'linked';
    this.linkingId = null;
    this.successMessage = '';
  }

  clearLink(row: EventRequirement): void {
    row.linked = null;
    if (row.status === 'linked') row.status = 'open';
    this.successMessage = '';
  }

  matchesSearch(name: string): boolean {
    return name.toLowerCase().includes(this.search.trim().toLowerCase());
  }

  saveRequirements(form: NgForm): void {
    if (!this.event || this.saving || !this.canEdit) return;

    this.errorMessage = '';
    this.successMessage = '';
    if (form.invalid || this.requirements.some((row) =>
      !row.label.trim() || !row.category.trim() || !Number.isInteger(row.quantity) || row.quantity < 1)) {
      this.errorMessage = 'Enter a name, category and positive whole quantity for each requirement.';
      return;
    }

    this.saving = true;
    const requirements = this.requirements.map((row) => ({
      ...row,
      label: row.label.trim(),
      category: row.category.trim(),
      notes: row.notes.trim(),
    }));
    this.eventService.updateEvent({ ...this.event, requirements }).subscribe({
      next: (event) => {
        this.event = event;

        this.requirements = event.requirements.map((row) => ({ ...row }));
        this.saving = false;
        this.successMessage = 'Requirements saved.';
      },
      error: () => {
        this.saving = false;
        this.errorMessage = 'Could not save your requirements. Please try again.';
      },
    });
  }
}
