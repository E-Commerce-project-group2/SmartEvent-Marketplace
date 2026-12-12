import type { Product } from '../../../core/models/product.model';

const illustratedProducts: Readonly<Record<string, string>> = {
  '1': 'Banquet Chair',
  '2': 'Conference Table',
  '3': 'Lounge Sofa Set',
  '4': 'Round Dining Table',
  '5': 'Reception Desk',
  '6': 'Professional PA Speaker',
  '7': 'Wireless Microphone Set',
  '8': 'Digital Audio Mixer',
  '9': 'LED Stage Spotlight',
  '10': 'Moving Head Light',
  '11': '4K Projector',
  '12': 'LED Video Wall Panel',
  '13': 'Projection Screen',
  '14': 'Interactive Meeting Display',
  '15': 'Presentation Monitor',
  '16': 'Modular Stage Platform',
  '17': 'Speaker Podium',
  '18': 'Exhibition Booth',
  '19': 'Product Display Stand',
  '20': 'Crowd Control Barrier',
  '21': 'Wedding Arch',
  '22': 'Floral Backdrop',
  '23': 'Table Centerpiece Set',
  '24': 'Decorative Lighting Set',
  '25': 'Graduation Decoration Kit',
  '26': 'DSLR Camera Kit',
  '27': 'Professional Video Camera',
  '28': 'Camera Tripod',
  '29': 'Photo Booth',
  '30': 'Live Streaming Equipment Kit',
  '31': 'Outdoor Event Tent',
  '32': 'Portable Power Generator',
  '33': 'Portable Air Conditioner',
  '34': 'Extension Cable Kit',
  '35': 'Temporary Event Flooring',
  '37': 'Wedding Essentials Package',
  '38': 'Conference Package',
  '39': 'Exhibition Package',
  '40': 'Laptop for Event Tech',
};

/** Storefront-only illustrations for the existing demo catalog. */
export function catalogIllustration(product: Pick<Product, 'id' | 'name'>, index = 0): string | undefined {
  if (illustratedProducts[product.id] !== product.name) return undefined;
  const detail = index === 1 && Number(product.id) <= 35;
  return '/ensemble-public/catalog/' + product.id + (detail ? '-detail' : '') + '.jpg';
}

export function catalogPhoto(product: Pick<Product, 'id' | 'name' | 'images'> | undefined | null, index = 0): string {
  return product ? catalogIllustration(product, index) ?? product.images?.[index]?.url ?? '' : '';
}
