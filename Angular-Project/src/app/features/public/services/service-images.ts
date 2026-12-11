import type { ServiceRecord, ServiceType } from '../../../core/models/service.model';

const CATEGORY_IMAGES: Record<string, string> = {
  'venue-space-booking': '/ensemble-public/venue.webp',
  'food-catering': '/ensemble-public/catering.webp',
  'event-planning': '/ensemble-public/coordinators.webp',
  'decoration-design': '/ensemble-public/gala-editorial.webp',
  'photography-media': '/ensemble-public/service-photography.png',
  'sound-lighting-technical': '/ensemble-public/production.webp',
  'transport-delivery-setup': '/ensemble-public/service-delivery.png',
  delivery: '/ensemble-public/service-delivery.png',
};

const CATEGORY_ID_IMAGES: Record<string, string> = {
  '1': CATEGORY_IMAGES['venue-space-booking'],
  '2': CATEGORY_IMAGES['food-catering'],
  '3': CATEGORY_IMAGES['event-planning'],
  '4': CATEGORY_IMAGES['decoration-design'],
  '5': CATEGORY_IMAGES['photography-media'],
  '6': CATEGORY_IMAGES['sound-lighting-technical'],
  '7': CATEGORY_IMAGES['transport-delivery-setup'],
  '15': CATEGORY_IMAGES['delivery'],
};

export function isSeededPlaceholderImage(url: string | undefined): boolean {
  return !!url && url.includes('picsum.photos/seed/smartevent-cover-');
}

export function categoryServiceImage(service: Pick<ServiceRecord, 'serviceType' | 'categoryId'>, categorySlug = ''): string {
  return CATEGORY_IMAGES[categorySlug] ?? CATEGORY_ID_IMAGES[service.categoryId]
    ?? (service.serviceType === 'venue' ? CATEGORY_IMAGES['venue-space-booking']
      : service.serviceType === 'catering' ? CATEGORY_IMAGES['food-catering']
        : CATEGORY_IMAGES['event-planning']);
}

export function serviceCardImage(service: ServiceRecord, categorySlug = ''): { url: string; alt: string } {
  const uploaded = service.images?.find((image) => image.url && !isSeededPlaceholderImage(image.url));
  return uploaded
    ? { url: uploaded.url, alt: uploaded.alt || service.name }
    : { url: categoryServiceImage(service, categorySlug), alt: `${service.name} ${categorySlug.replaceAll('-', ' ') || 'event service'}` };
}

export function serviceGalleryImages(service: ServiceRecord | null, categorySlug = ''): { url: string; alt: string }[] {
  if (!service) return [];
  const uploaded = service.images?.filter((image) => image.url && !isSeededPlaceholderImage(image.url))
    .map((image) => ({ url: image.url, alt: image.alt || service.name })) ?? [];
  return uploaded.length
    ? uploaded
    : [{ url: categoryServiceImage(service, categorySlug), alt: `${service.name} event service` }];
}