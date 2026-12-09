# Nada integration handoff

## Revised customer flow — 9 Dec 2026

The updated work packages supplement the existing tasks. Customer DFDs 10, 21, 44 and 49 describe logical data flows. The revised transaction sequence needs the team decisions in the updated tasks before it can replace the current checkout.

The existing equipment path has been exercised in a browser with isolated API data: supplier grouping, event reminders, quantity updates, event-linked checkout, and mock payment creating purchase and rental records before clearing the cart. The fixture verifies the handoff without writing to the team's MockAPI resources.

| Packages | Integration boundary |
| --- | --- |
| HOME-04 | The Home UI reads `HOME_PROVIDER_CATEGORIES` in `members/nada/home-provider-categories.ts`. Register a loader returning the eight canonical category IDs, labels and actual browse routes after Tariq and Dana publish them. An incomplete catalog leaves the existing marketplace browse links available. Equipment browsing remains separate from the provider taxonomy. |
| HOME-05, AI-SHOP-01, AI-SHOP-02, UI-01 | Home links to the existing `/ai/chat` and `/ai/event-designer`. Chat renders the shared `AiResultComponent` cards. Local-model tests passed for model health, event design and image generation, room scanning and redesign, feasibility, Arabic equipment recommendations and assistant search against the isolated catalog. Live listing grounding still needs the catalog integration below. |
| CART-07 | Keep the existing equipment contract until Dana and Yaqeen agree on service line identity, dates, quantities, status and checkout behavior. Do not put service IDs in `productId`. |
| CART-08, CART-09 | Group equipment by the approved supplier's ID and display rental delivery, refundable deposits and the estimated amount due using the current checkout calculation. Carrier charges, payer rules and deduplication across shipments belong to the approved delivery and unified-checkout contracts. |
| REV-09, REV-10 | Delivery reviews need a completed shipment and a provider identity. The quality score needs an agreed formula, published inputs and minimum data rules. Keep the existing review targets unchanged until those contracts are approved. |
| AI-SHOP-03, AI-SHOP-04 | The cart shows open requirements and upcoming dates for linked, accessible active events using Marwa's `EventService`. Known equipment requirements link to the existing product search. These links leave the cart unchanged. Model explanations and verified alternative offers still need the shared gateway and the catalog owners. Explicit customer confirmation precedes any cart action. |

Live-catalog check: the shared `AiCatalogService` currently reads `products`, `services`, `rentals` and `orders` from the default MockAPI project. Those four reads returned 404 while the storefront product resource returned 200. The AI owner needs to connect the read-only catalog to the existing resource owners' services and normalize their records before real recommendation cards can be verified. The existing assistant tests use an isolated catalog.

Unified checkout handoff (ORD-11 to ORD-14): Nada's cart supplies the cart ID, line IDs, quantity, event ID and requested dates. Dana and Yaqeen need to agree on the equivalent service/booking fields before the cart can send those lines. Checkout owns revalidation, the approved price snapshot, supplier acceptance, holds, linked fulfillment records and payment. The current cart estimate uses existing rental terms until the checkout exposes the agreed carrier quote and payer; it does not create a Master Order, hold or shipment.

Yaqeen's proposed request and delivery reply are represented in `cart/unified-checkout.ts`. `buildUnifiedCheckoutRequest` forwards equipment lines and accepts service lines from the future booking source; it leaves stored equipment records unchanged. `summarizeUnifiedDeliveries` counts a quoted customer-paid trip once by `deliveryRef`. Pending quotes leave the final fee unknown and a quoted zero is valid. This adapter is ready for a caller once Yaqeen shares the Angular method or endpoint and Dana confirms the source of service lines. The public cart continues to use the existing checkout until then.

Tariq's live `masterOrders` resource returned two stored records with separate `id` and `checkoutId`, `items`, `supplierGroups`, `addressSnapshots`, `deliveries` and `totals`. It stores delivery lifecycle `status`, while the cart proposal expects a distinct `quoteStatus`. A pending lifecycle record can already carry a fee, so neither `status` nor the presence of a numeric fee can independently determine the quote status. Yaqeen's checkout adapter needs to define the lookup/correlation key and return an explicit quote status before the cart can display a final fee. Neither sample returned `payment`, `records` or `statusHistory`; confirm where transaction and child-record links will be persisted. The verification used GET only.

Routes exercised in the browser include `/`, `/about`, `/contact`, `/cart`, `/products/wishlist` and `/account/reviews`. The isolated fixture covered Contact submission, Wishlist save and removal, and viewing a company reply, editing and deleting a review. Wishlist resolves public products and services through their existing catalog services when the global adapter is absent.

## Connect each owner service

Register the tokens in `team-integrations.ts` with useFactory adapters that call the owning Angular service. Put those registrations in an application-level provider so the cart, account and detail modules can all resolve them. The tokens do not define new MockAPI resources.

| Token | Owner services | What the adapter does |
| --- | --- | --- |
| ENSEMBLE_CATALOG | Abdallah's ProductService and Dana's ServiceCatalogService | Look up the exact ID. Normalize product price, stock and image to CartProduct, and service title/image to SavedListing. Return null for missing or unavailable listings. |
| ENSEMBLE_RENTAL_AVAILABILITY | Yaqeen's AvailabilityService | Forward the product ID, start date, end date and quantity to isAvailable. |
| ENSEMBLE_CONTACT | Sara's ContactService | `ContactComponent` binds the token locally with `useExisting: ContactService`. The service writes to the same `contactMessages` resource read by `/dashboard/admin/contact`. |
| ENSEMBLE_REVIEW_LINKS | Yaqeen's OrderService/RentalService, Dana's BookingService, and the target catalog or company service | Return a completed source reference only when it belongs to the customer and target. Write the recalculated public rating and count to the corresponding owner's service. |
| ENSEMBLE_COMMENTS | Marwa's `MARWA_COMMENT_THREAD_PROVIDER` | The AppModule owner imports the existing provider from `features/customer/events/services/comment-thread-provider` and adds it to `providers`. It already maps published comments and forwards post, reply and like/unlike. |

## Owner UI slots

### Sara handoff: review summaries and public page copy

- **Rating writes.** Nada owns recomputing published ratings in `ReviewService`. The application provider owner wires `ENSEMBLE_REVIEW_LINKS` to the resource owners: Abdallah writes the product average/count (including its flat count where the schema requires it), Dana writes `services.rating`, and Tariq writes the public company `rating` and `reviewCount`. Completed purchase, rental or booking evidence comes from Yaqeen and Dana through `verifyPurchase`. Sara continues to moderate through `ReviewService.setVisibility`.
- **Supplier reports.** `ReviewService.publishedCompanyFeedback(companyId)` exposes average and count for published product, service and company reviews separately, including the average and count of the verified subset. An empty group has a null average. The report can use these as evidence; shipment-linked delivery ratings and an approved supplier score formula are still separate dependencies.
- **Public page copy.** Proposed storage contract for ADM-08: stable text block IDs such as `home.hero.title`, `about.hero.title` and `contact.hero.description`, guarded admin writes with a revision, and a public read for the published text. Nada's pages can use their built-in text when the published copy is unavailable. Agree on a shared storage owner and publish policy before registration of `ADMIN_CONTENT`. Contact FAQ stays static.

- **Product details:** use CartService.add for signed-in shoppers or CartService.addAsGuest for guests. Each line carries a stable lineId and optional eventId. CartService.open merges the local guest records on sign-in. The current checkout removes purchased or rented lines after their transaction records have been saved.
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

The cart can validate purchases using Abdallah's product adapter and Tareq's approved company directory while the app-level catalog provider is pending. If the rental availability provider is absent, the cart uses Yaqeen's rental service and checkout availability calculation to validate dates, existing reservations and overlapping cart quantities.
