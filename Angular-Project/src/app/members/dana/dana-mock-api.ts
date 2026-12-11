import { HttpClient } from '@angular/common/http';
import { InjectionToken, Injector, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { MockApiService } from '../../core/data/mock-api.service';

const DANA_API_BASE_URL = 'https://6b18444a024dcaf4a4c13288.mockapi.io';

export function routeDanaApiUrl(url: string): string {
  return DANA_API_BASE_URL + url.slice(environment.mockApi.baseUrl.length);
}

/** Reuse the shared MockApiService behavior with Dana's services and bookings project. */
export const DANA_MOCK_API = new InjectionToken<MockApiService>('Dana services and bookings MockAPI', {
  providedIn: 'root',
  factory: () => {
    const parent = inject(Injector);
    const client = inject(HttpClient);
    return Injector.create({
      parent,
      providers: [
        MockApiService,
        {
          provide: HttpClient,
          useValue: new HttpClient({
            handle: (request) => client.request(request.clone({
              url: routeDanaApiUrl(request.url),
            })),
          }),
        },
      ],
    }).get(MockApiService);
  },
});
