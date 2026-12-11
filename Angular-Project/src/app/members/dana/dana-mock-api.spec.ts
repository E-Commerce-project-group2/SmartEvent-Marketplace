import '@angular/compiler';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { environment } from '../../../environments/environment';
import { routeDanaApiUrl } from './dana-mock-api';

test('routes Dana service and booking resources to Dana’s MockAPI, not the default project', () => {
  assert.equal(
    routeDanaApiUrl(`${environment.mockApi.baseUrl}/api/v1/services`),
    'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/services',
  );
  assert.equal(
    routeDanaApiUrl(`${environment.mockApi.baseUrl}/api/v1/bookings`),
    'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/bookings',
  );
});
