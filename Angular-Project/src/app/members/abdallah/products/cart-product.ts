import type { Product } from '../../../core/models/product.model';
import type { CartProduct } from '../../nada/team-integrations';

/**
 * Hand-over for Nada's cart and wishlist (ENSEMBLE_CATALOG in members/nada/INTEGRATION.md): the product as the cart
 * needs it. Returns null when the product is not public, so the cart shows "no longer available".
 * Whoever registers the ENSEMBLE_CATALOG provider calls this inside product(id), with ProductService.getById(id).
 */
export function toCartProduct(product: Product | null): CartProduct | null {
  if (!product || product.status !== 'published' || !product.isActive) return null;
  return {
    id: product.id,
    name: product.name,
    imageUrl: product.images[0]?.url,
    salePrice: product.sale?.price,
    dailyRentalPrice: product.rental?.dailyPrice,
    saleStock: product.stock.forSale,
    rentalStock: product.stock.forRent,
  };
}
