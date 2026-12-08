import { HttpClient } from '@angular/common/http';
import { InjectionToken, Injector, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { MockApiService } from '../data/mock-api.service';

const baseUrl = 'https://6abb6898b2118ed7abb887f8.mockapi.io/FAKE-API';

/** Reuse the shared MockAPI behavior with Nada's separate MockAPI project. */
export const NADA_MOCK_API = new InjectionToken<MockApiService>('Cart and review MockAPI', {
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
