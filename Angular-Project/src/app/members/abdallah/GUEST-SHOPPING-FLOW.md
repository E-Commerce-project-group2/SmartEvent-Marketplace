# Guest shopping flow (10 Dec 2026)

A visitor can browse, search, filter, compare, pick buy or rent, check availability, add to the cart, and view, change and remove cart lines **without signing in**. Sign in is asked only at checkout. Nada, Tariq and Yaqeen approved changes to their files for this flow only. No new MockAPI resource and no new field was added; the guest cart is the existing `localStorage['ensemble.guest-cart']`.

## The flow

1. **Browse and add.** Product and package details accept a guest. The line goes to `CartService.addAsGuest`; nothing is written to MockAPI, so no stock is reserved and no order exists. Adding the same line again is refused with a message (change the quantity in the cart).
2. **Cart.** `/cart` is open to everyone. A guest sees the same page: supplier groups, prices re-checked by `CartCatalogService`, quantity change and remove (`setGuestQuantity`, `removeGuest`). A guest has no wishlist button and no service lines. The navbar shows a cart icon with the item count to guests and customers (not to admin, company or provider accounts).
3. **Checkout.** "Sign in to check out" goes to `/cart/checkout`. The route needs a signed-in **customer** (`roleGuard(['customer'])`), so a guest is sent to `/auth/login?returnUrl=/cart/checkout`. "Create an account" goes to `/auth/register?returnUrl=/cart/checkout`.
4. **Return address.** `returnUrl` is kept through Login, the Login-to-Register link, Register, the route guards' enrollment redirect and Enroll (`landingUrl(me, returnUrl)`). Only a customer follows a `/cart` address; any other role goes to its own home (`safeReturnUrl`).
5. **Merge.** When a **customer** signs in, `CartService.open` merges the guest cart into the saved cart in the same write queue as every other cart write (so two pages opening the cart never merge twice). Rules (`core/services/cart-merge.ts`):
   - same product, same offer (buy or rent), same rental dates, same event: quantities are **added**;
   - a rental of the same product on different dates stays a separate line;
   - the customer's existing line keeps its id and price;
   - the guest copy is removed only after the saved cart holds every line; a failed save leaves the guest cart untouched;
   - nothing is trimmed or dropped. If a combined quantity is above the stock, the cart marks the line unavailable ("There are not enough units in stock."), says what was combined ("Banquet Chair: 4 + 8 = 12") and blocks checkout until the customer lowers it. Checkout repeats the check.
   An admin, company or provider account signing in does **not** take the guest cart; it stays in the browser.
6. **Revalidation.** `CartCheckoutService.quote` (also run again at payment) requires the signed-in customer, then checks: product published and active, **supplier approved** (`CompanyService.listPublic`, the same list the cart page uses), quantity against sale stock, rental dates, maintenance periods and rental availability including the other lines of the same cart. The cart page also marks a line unavailable when its supplier is no longer approved.
7. **Checkout and mock payment** are unchanged (Security Deposit, delivery, payment rules).

## Files changed, by owner
| Owner | Files |
|---|---|
| Nada (cart) | `core/services/cart.service.ts`, `core/services/cart-merge.ts` (new), `features/customer/cart/cart.module.ts`, `pages/cart/cart.component.{ts,html}`, `members/nada/cart/cart-catalog.service.ts` |
| Tariq (auth, navbar, i18n) | `core/auth/auth.guards.ts`, `core/auth/auth.models.ts`, Login, Register, Enroll pages, `layouts/navbar/*`, `core/i18n/page-dictionary.ts` (`ui.guest-*`, `ui.cart-items`), `core/i18n/message-dictionary.ts` (`msg-guest.1-5`), auth tests |
| Yaqeen (checkout) | `features/customer/cart/cart-checkout.service.ts`, `pages/checkout/checkout.component.{ts,html}` |
| Abdallah (products) | product details and package details (guest note, "View cart" button, shared guest cart reader, accounts that cannot shop are told so), tests `tests/guest-cart.spec.ts`, `tests/guest-checkout.spec.ts` |

## Behaviour to know
- A signed-in company, provider or admin account cannot add to a cart (message) and is sent to the forbidden page at checkout.
- The merge notice shows once on the cart or checkout page, and goes when the customer continues to payment or dismisses it.
- Guest lines keep the price they had when added; the cart shows "Price updated" and the checkout uses the current price.
- Not changed: rental stock is not decremented by the cart; availability is calculated.

## Verification (isolated fixtures, nothing reached live MockAPI)
Run on the final tree: Products & Inventory 315/315, auth 231/231, integration 194/194, booking availability 29/29, Dana delivery 7/7, AI offline 75/75, i18n check OK, `tsc` clean (app and specs), production build passes.

Browser scenarios (in-memory fake of every MockAPI host injected by a local proxy; 0 requests blocked, 0 writes by guests):
1. guest buys; 2. guest rents; 3. several products from two suppliers; 4. quantity change, remove, a quantity of 0 refused, a quantity above stock marked unavailable and kept; 5. refresh keeps the cart; 6. "Sign in to check out" lands on login with the return address, then checkout, and the cart is merged (4 + 3 = 7); 7. enrollment with the return address lands on checkout and creates the new customer's cart from the guest cart; 8. merge with an existing cart; 9. 4 + 8 = 12 over a stock of 10: kept, flagged, checkout blocked; 10. the same rental product on two date ranges stays two lines; 11. supplier suspended: cart line blocked and checkout refuses ("Supplier not approved: Banquet Chair"); 12. admin and company sign in: no merge, guest cart kept, landed on their dashboards; 13. mock checkout with the test wallet created a paid order and the confirmation page, and emptied the cart; 14. 375 px and 1280 px, English and Arabic (RTL): no horizontal overflow.

**Not verified:** a real Firebase sign in or registration (nobody typed a password; the registration submit-to-enrollment address is covered by a unit test and the enrollment hop by the browser run); the rental order path of the mock payment (rental pricing is covered by the quote tests); a real phone.
