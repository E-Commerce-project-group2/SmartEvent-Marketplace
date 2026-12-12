import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subject, catchError, defer, distinctUntilChanged, firstValueFrom, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { listBody } from '../../../../core/data/api-read';
import { UserService } from '../../../../core/data/user.service';
import { SharedModule } from '../../../../shared/shared.module';
import { isValidVenuePhotoUrl } from '../../../customer/events/event.helpers';
import type { EventModel } from '../../../customer/events/models/event.model';
import { EventService } from '../../../customer/events/services/event.service';
import { compareNewest } from '../../admin-records';

// The read-only collection URL documented in docs/MOCKAPI-EVENTS.md and used by customer EventService.
const EVENTS_RESOURCE = 'https://6b184cd7024dcaf4a4c13d1d.mockapi.io/api/events';

interface EventRow {
  event: EventModel;
  owner: string;
}

interface ViewState {
  id: string | null;
  status: 'loading' | 'ready' | 'error' | 'not-found';
  rows: EventRow[];
}

@Component({
  selector: 'app-admin-events',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './admin-events.component.html',
  styleUrl: './admin-events.component.css',
})
export class AdminEventsComponent {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  private readonly events = inject(EventService);
  private readonly route = inject(ActivatedRoute);
  readonly refresh = new Subject<void>();

  get canRead(): boolean { return this.auth.hasRole(['admin']); }

  readonly view = this.route.paramMap.pipe(
    map(params => params.get('id')),
    distinctUntilChanged(),
    switchMap(id => this.refresh.pipe(
      startWith(undefined),
      switchMap(() => defer(() => this.load(id)).pipe(
        catchError((error: unknown) => {
          const status = id && error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error';
          return of<ViewState>({ id, status, rows: [] });
        }),
        startWith<ViewState>({ id, status: 'loading', rows: [] }),
      )),
    )),
  );

  photoOf(event: EventModel): string | undefined {
    const url = event.venue?.photoUrl?.trim();
    return url && isValidVenuePhotoUrl(url) ? url : undefined;
  }

  private async load(id: string | null): Promise<ViewState> {
    if (!this.canRead) return { id, status: 'error', rows: [] };

    if (id) {
      const event = await firstValueFrom(this.events.getEvent(id));
      if (event?.id !== id) return { id, status: 'not-found', rows: [] };
      const owner = await this.users.getById(event.userId).catch(() => null);
      return { id, status: 'ready', rows: [{ event, owner: owner?.name || event.userId }] };
    }

    const body = await firstValueFrom(this.http.get<unknown>(EVENTS_RESOURCE));
    const events = listBody<EventModel>(body);
    if (!events.length) return { id, status: 'ready', rows: [] };
    const users = await this.users.list().catch(() => []);
    const names = new Map(users.map(user => [user.id, user.name]));
    const rows = events.map(event => ({ event, owner: names.get(event.userId) || event.userId }));
    rows.sort((a, b) => compareNewest(a.event.createdAt, b.event.createdAt));
    return { id, status: 'ready', rows };
  }
}
