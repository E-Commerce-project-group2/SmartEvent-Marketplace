import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import type { BookingRecord } from '../models/booking.model';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { BookingService } from '../services/booking.service';
import { CategoryService } from '../services/category.service';
import { SharedModule } from '../../shared/shared.module';
import { completeMilestone, milestonesFor, nextMilestone, readMilestones } from './category-milestones';
import type { MilestoneDef, MilestoneRecord } from './category-milestones';

const slugCache = new Map<string, Promise<string | null>>();

/** Category steps of one confirmed booking, for the provider and for the customer (DFD SP23–SP56). */
@Component({
  selector: 'app-booking-milestones',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="milestones" *ngIf="defs.length && booking.status === 'confirmed'" [attr.aria-label]="'ui.ms-title' | t">
      <h3>{{ 'ui.ms-title' | t }}</h3>
      <ol>
        <li *ngFor="let d of defs">
          <span>{{ d.label | tr }}</span>
          <ng-container *ngIf="doneOf(d) as m; else notDone"> ✓ {{ m.doneAt | date:'medium' }}<span *ngIf="m.note"> · {{ m.note }}</span></ng-container>
          <ng-template #notDone><span class="text-muted"> · {{ (d.by === 'customer' ? 'ui.ms-by-customer' : 'ui.ms-by-provider') | t }}</span></ng-template>
        </li>
      </ol>
      <div *ngIf="next && next.by === actor">
        <label>{{ 'ui.ms-note' | t }} <input class="form-control" [name]="'ms' + booking.id" [(ngModel)]="note" maxlength="300" /></label>
        <button type="button" class="btn btn-primary" (click)="mark()" [disabled]="busy">{{ 'ui.ms-mark' | t }} {{ next.label | tr }}</button>
      </div>
      <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    </section>
  `,
})
export class BookingMilestonesComponent implements OnChanges {
  @Input({ required: true }) booking!: BookingRecord;
  @Input() actor: 'provider' | 'customer' = 'provider';
  @Output() changed = new EventEmitter<BookingRecord>();
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);
  private readonly bookings = inject(BookingService);
  slug: string | null = null;
  defs: MilestoneDef[] = [];
  note = '';
  busy = false;
  error = '';

  async ngOnChanges(): Promise<void> {
    const id = String(this.booking?.companyId ?? '');
    if (!id) return;
    if (!slugCache.has(id)) slugCache.set(id, this.lookup(id));
    this.slug = await slugCache.get(id)!;
    this.defs = milestonesFor(this.slug);
  }

  private async lookup(companyId: string): Promise<string | null> {
    try {
      const [company, cats] = await Promise.all([this.companies.getById(companyId), this.categories.listProviderCategories()]);
      return cats.find((c) => String(c.id) === String(company?.serviceCategoryId))?.slug ?? null;
    } catch {
      return null;
    }
  }

  get done(): MilestoneRecord[] {
    return readMilestones(this.booking?.milestones);
  }

  get next(): MilestoneDef | null {
    return nextMilestone(this.slug, this.done);
  }

  doneOf(d: MilestoneDef): MilestoneRecord | undefined {
    return this.done.find((m) => m.code === d.code);
  }

  async mark(): Promise<void> {
    const user = this.auth.user();
    const next = this.next;
    if (!user || !next || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      if (this.actor === 'provider' && String(user.companyId) !== String(this.booking.companyId)) throw new Error('This booking is not for your company.');
      if (this.actor === 'customer' && String(user.id) !== String(this.booking.customerId)) throw new Error('This booking is not yours.');
      const fresh = (await this.bookings.getById(this.booking.id)) ?? this.booking;
      const list = completeMilestone(fresh, this.slug, next.code, this.actor, user.id, this.note);
      const saved = await this.bookings.saveMilestones(this.booking.id, list);
      if (!saved) throw new Error('The step was not saved. Refresh and try again.');
      this.note = '';
      this.changed.emit(saved);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The step was not saved. Refresh and try again.';
    } finally {
      this.busy = false;
    }
  }
}
