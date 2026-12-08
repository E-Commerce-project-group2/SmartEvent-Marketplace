import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/** The single wrapper around the External API. Nobody else uses HttpClient for data. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  get<T>(path: string, params?: Record<string, string | number>): Promise<T> {
    return this.http.get<T>(`${environment.externalApiUrl}${path}`, { params }).toPromise() as Promise<T>;
  }
}
