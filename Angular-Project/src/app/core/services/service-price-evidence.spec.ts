import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServiceRecord } from '../models/service.model';
import { servicePriceEvidence } from './service-price-evidence';

const row = (id: string, amount: number, overrides: Partial<ServiceRecord> = {}): ServiceRecord => ({
  id, companyId: `company-${id}`, categoryId: 'photo', serviceType: 'service', name: `Offer ${id}`, description: '', images: [],
  pricing: { model: 'fixed', amount, currency: 'JOD' }, packages: [], coverage: { cities: ['Amman'] },
  availability: { leadTimeDays: 1, blockedDates: [] }, venue: null, catering: null, bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published', createdAt: '',
  ...overrides,
});

test('computes min, median and max from published comparable listings only', () => {
  const current = row('current', 100);
  const evidence = servicePriceEvidence(current, [row('a', 80), row('b', 120), row('c', 100)], 'current');
  assert.deepEqual(evidence, { count: 3, min: 80, median: 100, max: 120 });
});

test('excludes other categories, pricing models, currencies, and suspended records', () => {
  const current = row('current', 100);
  const evidence = servicePriceEvidence(current, [
    row('valid', 90), row('other-category', 10, { categoryId: 'venue' }),
    row('other-model', 10, { pricing: { model: 'per_hour', amount: 10, currency: 'JOD' } }),
    row('other-currency', 10, { pricing: { model: 'fixed', amount: 10, currency: 'USD' } }),
    row('hidden', 10, { status: 'suspended' }),
  ], 'current');
  assert.deepEqual(evidence, { count: 1, min: 90, median: 90, max: 90 });
});

test('compares prices only in overlapping service areas', () => {
  const current = row('current', 100, { coverage: { cities: ['Amman'] } });
  const evidence = servicePriceEvidence(current, [
    row('same-area', 90, { coverage: { cities: ['amman'] } }),
    row('different-area', 20, { coverage: { cities: ['Aqaba'] } }),
    row('no-area', 10, { coverage: { cities: [] } }),
  ], 'current');
  assert.deepEqual(evidence, { count: 1, min: 90, median: 90, max: 90 });
  assert.deepEqual(servicePriceEvidence({ ...current, coverage: { cities: [] } }, [row('other', 90)]), { count: 0, min: null, median: null, max: null });
});
