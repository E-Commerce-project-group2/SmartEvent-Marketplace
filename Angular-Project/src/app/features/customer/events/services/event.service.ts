import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { getEventRole } from '../event.helpers';
import type { EventModel } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class EventService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://6b184cd7024dcaf4a4c13d1d.mockapi.io/api/events';

  getEvents(userId: string): Observable<EventModel[]> {
    return this.http.get<EventModel[]>(this.apiUrl).pipe(
      map((events) => events.filter((event) => event.userId === userId)),
    );
  }

  getAccessibleEvents(userId: string): Observable<EventModel[]> {
    return this.http.get<EventModel[]>(this.apiUrl).pipe(
      map((events) => events.filter((event) => getEventRole(event, userId) !== null)),
    );
  }

  getEvent(id: string): Observable<EventModel> {
    return this.http.get<EventModel>(this.apiUrl + '/' + encodeURIComponent(id));
  }

  createEvent(event: Omit<EventModel, 'id'>): Observable<EventModel> {
    return this.http.post<EventModel>(this.apiUrl, event);
  }

  updateEvent(event: EventModel): Observable<EventModel> {
    return this.http.put<EventModel>(
      this.apiUrl + '/' + encodeURIComponent(event.id),
      event,
    );
  }

  deleteEvent(id: string): Observable<EventModel> {
    return this.http.delete<EventModel>(this.apiUrl + '/' + encodeURIComponent(id));
  }
}
