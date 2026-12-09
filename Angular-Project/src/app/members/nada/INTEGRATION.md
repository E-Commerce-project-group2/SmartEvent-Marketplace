# Nada integration handoff

Routes already wired: /cart, /products/wishlist, /account/reviews and /contact. All four use the page-level Ensemble stylesheet. Home and About are outside this pass.

## Connect each owner service

Register the tokens in `team-integrations.ts` with useFactory adapters that call the owning Angular service. Put those registrations in an application-level provider so the cart, account and detail modules can all resolve them. The tokens do not define new MockAPI resources.

| Token | Owner services | What the adapter does |
| --- | --- | --- |
| ENSEMBLE_CATALOG | Abdallah's ProductService and Dana's ServiceCatalogService | Look up the exact ID. Normalize product price, stock and image to CartProduct, and service title/image to SavedListing. Return null for missing or unavailable listings. |
| ENSEMBLE_RENTAL_AVAILABILITY | Yaqeen's AvailabilityService | Forward the product ID, start date, end date and quantity to isAvailable. |
| ENSEMBLE_CONTACT | Sara's ContactService | Submit the ContactDraft to the agreed contactMessages contract. Reject the returned promise when delivery fails. |
| ENSEMBLE_REVIEW_LINKS | Yaqeen's OrderService/RentalService, Dana's BookingService, and the target catalog or company service | Return a completed source reference only when it belongs to the customer and target. Write the recalculated public rating and count to the corresponding owner's service. |
| ENSEMBLE_COMMENTS | Marwa's `MARWA_COMMENT_THREAD_PROVIDER` | The AppModule owner imports the existing provider from `features/customer/events/services/comment-thread-provider` and adds it to `providers`. It already maps published comments and forwards post, reply and like/unlike. |

## Owner UI slots

- **Product details:** use CartService.add for signed-in shoppers or CartService.addAsGuest for guests. Each line carries a stable lineId and optional eventId. CartService.open merges the local guest records on sign-in when the service is active. Checkout calls CartService.clear only once its persistence succeeds.
- **Header:** import CartBadgeComponent and add `<ensemble-cart-badge />`. Its count reacts to cart writes and refreshes after storage events from other tabs.
- **Product and service cards/details:** import WishlistToggleComponent and supply type (product or service) and refId. The same WishlistService is used by the Wishlist page. Storage stays account-scoped in the browser until shared storage is approved.
- **Detail pages:** Abdallah and Dana import `CommentThreadComponent` in their respective modules or standalone detail components and place `<ensemble-comment-thread [target]="commentTarget" />` in the product and service details templates. Set `commentTarget` when the listing loads, using `{ type: 'product', id: product.id }` or `{ type: 'service', id: service.id }`. Keep `ReviewPanelComponent` separate for star ratings and reviews.
- **Company and admin actions:** call `ReviewService.reply`, `ReviewService.setVisibility` (reviews) or `ReviewService.setCommentVisibility(id, 'hidden' | 'published')` (comments). Comment moderation forwards the change to Marwa's `CommentService`. The role check runs client-side. MockAPI does not enforce server-side permissions.
- **Checkout handoff:** Yaqeen's `/cart/checkout` reads the signed-in customer's persisted cart with `CartService.get(user.id)`. Keep `eventId` on each line through checkout. The Event Requirements purchase action writes a cart line only. Checkout and order creation are separate actions.

## Verification after owners merge

1. Try adding purchase and rental lines from product details, then sign in and verify guest merge and the header count. Confirm stock, overlapping rental periods and live prices before Checkout.
2. Save a product and service from their cards, reload the Wishlist and remove both.
3. Submit a review from a detail page, confirm it appears in My Reviews, edit and delete it, and confirm the target rating/count changes. Check company reply, admin moderation and comment/reaction routing.
4. Submit a test contact message and confirm that Sara's inbox receives it. Try a failed request and check that the draft remains visible.

The cart can validate purchases using Abdallah's product adapter and Tareq's approved company directory while the app-level catalog provider is pending. Rental validation still requires the availability provider. Contact displays a disabled send action until message delivery is configured.
