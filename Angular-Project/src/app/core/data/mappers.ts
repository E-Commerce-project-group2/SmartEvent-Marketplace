import type { Company, Product, Service, Venue } from './models';

// The only place that knows the raw External API shape. TODO: write once the API is chosen.
export const mapProduct = (_raw: unknown): Product => { throw new Error('mapProduct: not implemented'); };
export const mapService = (_raw: unknown): Service => { throw new Error('mapService: not implemented'); };
export const mapVenue = (_raw: unknown): Venue => { throw new Error('mapVenue: not implemented'); };
export const mapCompany = (_raw: unknown): Company => { throw new Error('mapCompany: not implemented'); };
