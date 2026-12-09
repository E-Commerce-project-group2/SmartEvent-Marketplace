import { HttpClient } from '@angular/common/http';
import { InjectionToken, Injector, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { MockApiService } from '../data/mock-api.service';

const baseUrl = 'https://6b1845c5024dcaf4a4c13432.mockapi.io';

/** Reuse the shared client for Sara's notifications and contactMessages resources. */
export const SARA_MOCK_API = new InjectionToken<MockApiService>('Sara MockAPI', {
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
              url: baseUrl + request.url.slice(environment.mockApi.baseUrl.length),
            })),
          }),
        },
      ],
    }).get(MockApiService);
  },
});
