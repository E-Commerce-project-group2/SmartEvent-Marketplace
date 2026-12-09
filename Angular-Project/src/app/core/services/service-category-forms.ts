import type { ServiceType } from '../models/service.model';

export interface ServiceCategoryField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'list' | 'boolean';
  required: boolean;
  mustBeTrue?: boolean;
}

export interface ServiceCategoryForm {
  key: string;
  fields: readonly ServiceCategoryField[];
}

const forms: Record<string, ServiceCategoryForm> = {
  venue: { key: 'venue', fields: [] },
  catering: { key: 'catering', fields: [] },
  planning: { key: 'planning', fields: [
    { key: 'planningScope', label: 'Planning services included', type: 'list', required: true },
    { key: 'eventTypes', label: 'Supported event types', type: 'list', required: true },
    { key: 'teamSize', label: 'Team size', type: 'number', required: true },
  ] },
  decoration: { key: 'decoration', fields: [
    { key: 'designStyles', label: 'Design styles', type: 'list', required: true },
    { key: 'materials', label: 'Materials available', type: 'list', required: true },
    { key: 'teamSize', label: 'Setup team size', type: 'number', required: true },
  ] },
  photography: { key: 'photography', fields: [
    { key: 'deliverables', label: 'Deliverables', type: 'list', required: true },
    { key: 'coverageHours', label: 'Coverage hours', type: 'number', required: true },
    { key: 'crewSize', label: 'Crew size', type: 'number', required: true },
    { key: 'usageRightsConfirmed', label: 'Usage rights and consent confirmed', type: 'boolean', required: true, mustBeTrue: true },
  ] },
  technical: { key: 'technical', fields: [
    { key: 'equipmentList', label: 'Equipment supplied', type: 'list', required: true },
    { key: 'technicianCount', label: 'Technicians included', type: 'number', required: true },
    { key: 'powerRequirements', label: 'Verified power requirements', type: 'text', required: true },
  ] },
  eventTransport: { key: 'event-transport', fields: [
    { key: 'vehicleTypes', label: 'Vehicle types available for setup', type: 'list', required: true },
    { key: 'verifiedPayloadKg', label: 'Verified payload limit (kg)', type: 'number', required: true },
    { key: 'setupServices', label: 'Setup services included', type: 'list', required: true },
  ] },
  delivery: { key: 'delivery', fields: [
    { key: 'verifiedMaxPayloadKg', label: 'Verified maximum payload (kg)', type: 'number', required: true },
    { key: 'verifiedMaxVolumeM3', label: 'Verified maximum volume (m³)', type: 'number', required: true },
    { key: 'coverageAreas', label: 'Verified service areas', type: 'list', required: true },
    { key: 'returnCollection', label: 'Collects rental returns', type: 'boolean', required: true },
  ] },
  general: { key: 'general', fields: [] },
};

export function serviceCategoryForm(slug: string): ServiceCategoryForm {
  const value = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (value.includes('venue')) return forms['venue'];
  if (value.includes('cater') || value.includes('food')) return forms['catering'];
  if (value.includes('planning') || value.includes('organization')) return forms['planning'];
  if (value.includes('decor')) return forms['decoration'];
  if (value.includes('photo') || value.includes('media')) return forms['photography'];
  if (value.includes('sound') || value.includes('light') || value.includes('technical')) return forms['technical'];
  if (value.includes('transport') || value.includes('setup')) return forms['eventTransport'];
  if (value.includes('delivery') || value.includes('logistic') || value.includes('return')) return forms['delivery'];
  return forms['general'];
}

export function serviceTypeForCategory(kind: 'service' | 'venue' | 'catering' | 'product'): ServiceType | null {
  if (kind === 'product') return null;
  return kind;
}

export type ServiceProviderDetail = string | number | boolean | string[];

export function validateServiceCategoryDetails(form: ServiceCategoryForm, values: Record<string, unknown>): string {
  for (const field of form.fields) {
    const value = values[field.key];
    const present = field.type === 'boolean'
      ? typeof value === 'boolean'
      : field.type === 'list'
        ? (Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.split(/[\n,]/).some((item) => item.trim()))
        : field.type === 'number'
          ? Number.isFinite(Number(value)) && Number(value) > 0
          : typeof value === 'string' && !!value.trim();
    if (field.required && !present) return `Complete “${field.label}” with provider-verified information.`;
    if (field.mustBeTrue && values[field.key] !== true) return `Confirm “${field.label}” before publishing.`;
  }
  return '';
}

export function normalizeServiceCategoryDetails(form: ServiceCategoryForm, values: Record<string, unknown>): Record<string, ServiceProviderDetail> {
  const result: Record<string, ServiceProviderDetail> = {};
  for (const field of form.fields) {
    const value = values[field.key];
    if (field.type === 'list') {
      const items = (Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,]/) : [])
        .map((item) => String(item).trim()).filter(Boolean);
      if (items.length) result[field.key] = items;
    } else if (field.type === 'number') {
      if (String(value ?? '').trim() !== '' && Number.isFinite(Number(value))) result[field.key] = Number(value);
    } else if (field.type === 'boolean') {
      if (typeof value === 'boolean') result[field.key] = value;
    } else if (typeof value === 'string' && value.trim()) {
      result[field.key] = value.trim();
    }
  }
  return result;
}
