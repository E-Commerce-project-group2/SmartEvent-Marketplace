import type { ServiceRecord } from '../models/service.model';

export interface ServicePriceEvidence {
  count: number;
  min: number | null;
  median: number | null;
  max: number | null;
}

export function servicePriceEvidence(current: Pick<ServiceRecord, 'categoryId' | 'serviceType' | 'pricing' | 'coverage'>, listings: readonly ServiceRecord[], currentId = ''): ServicePriceEvidence {
  const cities = current.coverage.cities.map((city) => city.trim().toLocaleLowerCase()).filter(Boolean);
  const prices = listings
    .filter((item) => item.id !== currentId && item.status === 'published'
      && item.categoryId === current.categoryId && item.serviceType === current.serviceType
      && item.pricing.model === current.pricing.model && item.pricing.currency === current.pricing.currency
      && cities.length > 0 && item.coverage.cities.some((city) => cities.includes(city.trim().toLocaleLowerCase()))
      && Number.isFinite(item.pricing.amount) && item.pricing.amount > 0)
    .map((item) => item.pricing.amount)
    .sort((a, b) => a - b);
  if (!prices.length) return { count: 0, min: null, median: null, max: null };
  const middle = Math.floor(prices.length / 2);
  const median = prices.length % 2 ? prices[middle]! : (prices[middle - 1]! + prices[middle]!) / 2;
  return { count: prices.length, min: prices[0]!, median, max: prices.at(-1)! };
}
