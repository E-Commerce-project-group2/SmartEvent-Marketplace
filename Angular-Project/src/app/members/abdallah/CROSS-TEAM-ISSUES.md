# Cross-team issues found during the integration review (10 Dec 2026)

These belong to other members' files. **I changed none of them.** Each line says who owns the file, where it is, and how sure I am:
**confirmed** = I re-read the code myself; **reported** = a read-only reviewer found it and I did not re-check it. Nothing was run signed in.

## Needs a fix before submission (high impact, small change)
| # | Owner | Issue | Where | State |
|---|---|---|---|---|
| 1 | Yaqeen | `?demo=1` with product id `5` swaps in a hard-coded product (200 units, company 1, 2 JOD/day, deposit 30). No environment guard, and the routes are live in production. | `features/customer/rentals/rental.service.ts:32-53, 117-120` (flag read from the query string in `rental-details`, `rental-checkout`, `payment`) | confirmed |
| 2 | Nada, Yaqeen | The cart and the checkout quote do not check that the product's company is approved (`catalogFactory.product` only returns the product). Products of a suspended company can be added and bought. Product Details, listing and compare do check. | `core/integration/app-integrations.ts:80-85`, `members/nada/cart/cart-catalog.service.ts:237-239`, `features/customer/cart/cart-checkout.service.ts` (quote) | confirmed in part |
| 3 | Dana | The provider availability calendar loads every company's services and every booking, and its blocked-date toggle writes to any service. | `features/service-provider/pages/service-provider-availability-calendar/*.component.ts` (`ngOnInit`, `toggleBlocked`) | confirmed |
| 4 | Dana | Every edit of a service writes `images: []`, `rating: {avg:0,count:0}` and `bookingTerms: []`; the form has no image field. | `members/dana/.../manage-services.component.ts` (`buildRecord`, `save`) | reported |
| 5 | Dana | A customer dispute sets `execution.status = 'disputed'` and no transition leaves it, so the booking never completes and cannot be reviewed. | `members/dana/.../booking-execution-rules.ts:51-54` | reported |
| 6 | Tariq | `ADMIN_CONTENT` has no provider, so the admin Content page is permanently "not connected". | `features/admin/pages/admin-content/admin-content.component.ts:11, 24` | confirmed |

## Stock and orders (affect my Inventory numbers)
| # | Owner | Issue | Where | State |
|---|---|---|---|---|
| 7 | Yaqeen | Sale stock is reduced only when the company confirms, not when the order is placed. Several paid orders can pass the quote and the company's confirm then fails. | `features/customer/cart/cart-checkout.service.ts:82`, `order.service.ts:132-157` | reported |
| 8 | Yaqeen | A customer cancel and a company confirm racing leave the order cancelled with the stock still reduced. | `order.service.ts:94-110, 155` | reported |
| 9 | Yaqeen | `StockService.reduce/restore` are called without the new `{ byUserId, reason, requestId }`, so the request id is random and a second tab can reduce twice. Passing a stable id (for example `order-<id>-confirm`) makes my apply-once rule work for orders too. | `order.service.ts:155-156` | reported |
| 10 | Yaqeen | `returnCheck.conditionBefore` is always `''`; nothing writes `rental.unitCodes`. So the condition baseline and unit history never fill. Patches are in `PROPOSALS.md`. | `payment.component.ts:169`, `cart-checkout.service.ts:218`, `rental.service.ts` (delivered branch) | confirmed (`unitCodes`), reported (`conditionBefore`) |
| 11 | Yaqeen | `overdue` and a rental `completed` are read in about 10 places and set nowhere; the overdue behaviour exists only as calculated holds. | many (`overdue` grep) | reported |
| 12 | Marwa | Event requirements create cart lines with a random id, Product Details uses `buy-<productId>`, so the same product can sit in the cart twice. | `features/customer/events/pages/event-requirements/event-requirements.component.ts:216`, `members/abdallah/products/product-rules.ts` (`buyLineId`) | reported |

## Workflows that end nowhere or cannot be reached
| # | Owner | Issue | State |
|---|---|---|---|
| 13 | Marwa, Yaqeen, Nada | An awarded RFQ quote creates no order, booking or cart line, and the winning supplier is not told. | reported |
| 14 | Starter owner, Nada | The wishlist page (`/products/wishlist`) has no link, `/rentals` (My Rentals) is linked only from one success box, and `CartBadgeComponent` is never rendered. (Advanced Search is now linked from my listing.) | reported |
| 15 | Dana | Two delivery UIs edit the same shipment rows; Dana's skips fleet matching, and a missing note shows the generic "changed or not allowed" message. | reported |
| 16 | Tariq | `categoryGuard` is declared and never used, so every approved provider can open every provider route. | reported |
| 17 | Dana | A confirmed booking cannot be cancelled by either side, and an accepted but unpaid booking blocks its slot with no expiry. | reported |

## Contracts and consistency
| # | Owner | Issue | State |
|---|---|---|---|
| 18 | Yaqeen, Nada | Reviews have no one-per-user guard, and unverified reviews count in the rating average that `ProductService.updateRating` stores. (`updateRating` itself is wired: `reviewLinksFactory` calls it.) | reported |
| 19 | Everyone | Two stock models exist on a product: the pools (`stock.forSale/forRent`) and the flat fields. My pages now read only the pools (`core/services/offer-stock.ts`); other pages and the AI adapter still mix them. | confirmed |
| 20 | Tariq | AI forms use the engine's category words; my adapter now maps real products to them (this pass). Any other source of AI products must do the same. | confirmed |
| 21 | Everyone | `TASKS.md`, `README.md` and `BUSINESS-RULES.md` still say AI is postponed, three roles, exactly 14 resources, and no task is struck through except ten of Tariq's. | confirmed |

## Not mine, not code
- A committed default seed password and the public Firebase web key (restrict the key in the Firebase console) - `scripts/seed-*.mjs`, `environment*.ts`.
- No `test` or `lint` script, no CI; the runners are `node ... run.mjs` files - Starter owner (`SET-10`, `REL-01`).
