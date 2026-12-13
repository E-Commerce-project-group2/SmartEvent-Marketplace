import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import { UserService } from '../../../../../core/data/user.service';
import { TranslateTextPipe } from '../../../../../core/i18n/i18n.pipes';
import { getEventRole } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';
import { addMember, changeRole, everyone, removeMember } from './event-team.rules';
import type { InviteRole } from './event-team.rules';

/**
 * AIF-26: the event team. The owner invites a customer by email as Editor (can change the plan) or Viewer (can only look),
 * changes roles and removes people. Every save re-reads the event first so another member's change is not overwritten.
 * Browser-only checks (MockAPI does not enforce roles): not server-side security.
 */
@Component({
  selector: 'app-event-team',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateTextPipe],
  template: `
    <section class="event-team" *ngIf="role">
      <h3>{{ 'Event team' | tr }}</h3>
      <ul class="members">
        <li *ngFor="let m of members; trackBy: byUser">
          <span dir="auto">{{ m.userId === userId ? ('You' | tr) : (m.name | tr) }}</span>
          <ng-container *ngIf="isOwner && m.role !== 'owner'; else fixedRole">
          <select class="form-select" [attr.aria-label]="'Role' | tr" [ngModel]="m.role" (ngModelChange)="setRole(m.userId, $event)" [disabled]="busy">
              <option value="editor">{{ 'Editor' | tr }}</option>
              <option value="viewer">{{ 'Viewer' | tr }}</option>
            </select>
            <button type="button" class="link" (click)="remove(m.userId)" [disabled]="busy">{{ 'Remove' | tr }}</button>
          </ng-container>
          <ng-template #fixedRole><small>{{ roleLabel(m.role) | tr }}</small></ng-template>
        </li>
      </ul>
      <form *ngIf="isOwner" (ngSubmit)="invite()" novalidate class="invite">
        <label>{{ 'Invite by email' | tr }}
          <input class="form-control" type="email" name="inviteEmail" [(ngModel)]="email" autocomplete="off" placeholder="name@example.com" />
        </label>
        <label>{{ 'Role' | tr }}
          <select class="form-select" name="inviteRole" [(ngModel)]="inviteRole">
            <option value="editor">{{ 'Editor' | tr }}</option>
            <option value="viewer">{{ 'Viewer' | tr }}</option>
          </select>
        </label>
        <button type="submit" class="btn btn-primary" [disabled]="busy || !email.trim()">{{ (busy ? 'Saving…' : 'Invite') | tr }}</button>
      </form>
      <p class="hint">{{ 'Editors can change the budget, schedule and tasks. Viewers can only look and tick their own tasks.' | tr }}</p>
      <p class="notice" role="status" *ngIf="notice">{{ notice | tr }}</p>
      <p class="form-error" role="alert" *ngIf="error">{{ error | tr }}</p>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .event-team { display: grid; gap: var(--space-2); }
    h3 { margin: 0; font-size: 16px; }
    .members { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
    .members li { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
    .members li > span { flex: 1; min-width: 120px; }
    .members select { width: auto; }
    .invite { display: grid; grid-template-columns: minmax(0, 2fr) minmax(7rem, 1fr) auto; gap: var(--space-3); align-items: end; }
    .invite label { display: grid; min-width: 0; gap: var(--space-1); }
    @media (max-width: 36rem) { .invite { grid-template-columns: 1fr; } }
    .hint { font-size: 12px; color: var(--text-muted); margin: 0; }
    small { color: var(--text-muted); }
    .link { background: none; border: 0; color: var(--primary); cursor: pointer; padding: 0; font-size: 12px; }
  `],
})
export class EventTeamComponent {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly events = inject(EventService);
  private readonly notifications = inject(NotificationService);

  @Input({ required: true }) event!: EventModel;
  @Output() readonly changed = new EventEmitter<EventModel>();

  email = '';
  inviteRole: InviteRole = 'editor';
  busy = false;
  error = '';
  notice = '';

  get userId(): string { return this.auth.user()?.id ?? ''; }
  get role() { return this.event && this.userId ? getEventRole(this.event, this.userId) : null; }
  get isOwner(): boolean { return this.role === 'owner'; }
  /** Built once per event object: a new array on every check would rebuild the role dropdowns and loop change detection. */
  private memo: { event: EventModel; members: ReturnType<typeof everyone> } | null = null;
  get members() {
    if (this.memo?.event !== this.event) this.memo = { event: this.event, members: everyone(this.event) };
    return this.memo.members;
  }
  byUser(_: number, m: { userId: string }): string { return m.userId; }

  roleLabel(role: string): string {
    return role === 'owner' ? 'Owner' : role === 'editor' ? 'Editor' : 'Viewer';
  }

  async invite(): Promise<void> {
    if (this.busy || !this.isOwner) return;
    this.busy = true; this.error = ''; this.notice = '';
    try {
      const person = await this.users.lookupForInvitation(this.email, this.userId);
      if (!person) { this.error = 'No active customer account was found with this email.'; return; }
      const saved = await this.save((fresh) => ({ ...fresh, team: this.withOwnerName(addMember(fresh, this.userId, person, this.inviteRole), fresh) }));
      this.email = '';
      this.notice = 'Added to the event team.';
      void this.notifications.notifyCollaboratorAdded(person.id, saved.id, saved.name).catch(() => false);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Could not update the team. Try again.';
    } finally { this.busy = false; }
  }

  async setRole(userId: string, role: InviteRole): Promise<void> {
    await this.run(() => this.save((fresh) => ({ ...fresh, team: changeRole(fresh, this.userId, userId, role) })), 'Role changed.');
  }

  async remove(userId: string): Promise<void> {
    await this.run(() => this.save((fresh) => ({ ...fresh, ...removeMember(fresh, this.userId, userId) })), 'Removed from the event team. Their open tasks are now unassigned.');
  }

  private async run(work: () => Promise<unknown>, done: string): Promise<void> {
    if (this.busy || !this.isOwner) return;
    this.busy = true; this.error = ''; this.notice = '';
    try { await work(); this.notice = done; }
    catch (e) { this.error = e instanceof Error ? e.message : 'Could not update the team. Try again.'; }
    finally { this.busy = false; }
  }

  /** The owner's own name is stored once so other members can see who the owner is. */
  private withOwnerName(team: EventModel['team'], fresh: EventModel): EventModel['team'] {
    const name = this.auth.user()?.name ?? '';
    const hasOwner = team.some((m) => m.userId === fresh.userId);
    const withOwner = hasOwner ? team : [{ userId: fresh.userId, role: 'owner' as const }, ...team];
    return withOwner.map((m) => (m.userId === fresh.userId && name ? { ...m, name: name.slice(0, 80) } : m));
  }

  /** Re-reads the event, applies the change and saves it. */
  private async save(change: (fresh: EventModel) => EventModel): Promise<EventModel> {
    const fresh = await firstValueFrom(this.events.getEvent(this.event.id));
    const current = { ...fresh, team: Array.isArray(fresh.team) ? fresh.team : [], tasks: Array.isArray(fresh.tasks) ? fresh.tasks : [] };
    const saved = await firstValueFrom(this.events.updateEvent(change(current)));
    this.event = saved;
    this.changed.emit(saved);
    return saved;
  }
}
