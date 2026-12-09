# Final integration audit

Date: 2026-12-09. Branch `feature/tariq-phases-01-10`, uncommitted working tree. Auditor: Claude Code, working for Tariq.
Nothing was committed, merged, pushed or deployed. No shared MockAPI record was created or changed: the only API call made was one read-only `GET /masterOrders`. No external resource was activated.

**Method.** I traced the code paths from the UI through the services to the records. A background search covered DI tokens, routes, error handling, loading flags and duplicated rules. I fixed what I confirmed. Each fix has a regression test that drives the real code: the pure rule, or the real Angular service with controlled dependencies. Then I re-ran every suite, the i18n check, `tsc` and the production build. I also checked the running app in a browser on port 4310, because port 4200 belongs to another session.

## 1. Bugs discovered and fixed

| ID | Severity | Modules | Root cause | Files | Correction | Verification |
|---|---|---|---|---|---|---|
| FIA-01 | **High** | Authorization, Orders, Rentals, Bookings, AI tools | `OrderService.create`, `RentalService.create` and `BookingService.create` checked nothing. Their routes only use `authGuard` (signed in), so a company, provider or admin account, or a caller passing another `customerId`, could create purchases, rentals and booking requests. | `features/customer/cart/order.service.ts`, `features/customer/rentals/rental.service.ts`, `core/services/booking.service.ts` | Each create now refuses the write unless the signed-in user is a customer and `customerId` is that user's id. Pages and AI tools share this one path. | `core/integration/customer-transactions.spec.ts` (2 tests) runs the real services: 5 refused identities, 0 HTTP POSTs, and the customer's write still succeeds. |
| FIA-02 | **High** | AI engine, Inventory | The AI `availableUnits` counted only reservations with legacy statuses (`requested/confirmed/handed_over`). Real rentals use `pending/approved/delivered/overdue`, so the assistant **always reported full stock as free**. Affected: the `check_availability` tool, shopping and planning forms, offer comparison. | `core/ai/utils/maths.ts` | The holding list now includes the real statuses (the same list as `HOLDING_STATUSES`, decision 28). | `core/ai/tests/unit.spec.ts`: each real holding status reserves units; returned, completed, cancelled and rejected rentals do not. |
| FIA-03 | **High** | Cart, Checkout, Decision 28 | `ENSEMBLE_RENTAL_AVAILABILITY` was defined but never provided, so the cart's full availability check never ran (optional injection). The unified checkout also skipped `periodError`. A customer could therefore pay for a rental during the company's blocked or maintenance period or outside its rental window; it was refused only later, at company approval. | `core/integration/app-integrations.ts`, `features/customer/cart/cart-checkout.service.ts` | Registered `RENTAL_AVAILABILITY_PROVIDER`. Checkout now applies `periodError` with the same rule as `AvailabilityService` and company approval. | `tsc`, production build, browser load with no DI error. The rule itself is covered by the existing availability tests. |
| FIA-04 | **High** | Financial reports, Deposits, Refunds | Revenue was `amount − max(deposit, refunds)`. An early-return or date-change refund on a rental whose deposit was still held was not subtracted, so revenue was overstated (200 paid, 50 deposit, 30 early refund gave 150 instead of 120). | `core/services/transaction-report-data.service.ts`, new `core/integration/paid-revenue.ts` | Revenue is now `min(amount − deposit − non-deposit refunds, amount − all refunds)`, never below 0. The deposit is never revenue, and a deposit return is not subtracted twice. | `core/integration/paid-revenue.spec.ts` (7 tests, including this regression). |
| FIA-05 | **Medium** | Master orders, Decision 10, Admin | (a) A booking paid later was added as an allocation, but the master totals were not raised, so admin reconciliation always reported a mismatch. (b) The admin page marked a booking paid only through `paymentId`, and counted `pricing.total` instead of the amount paid (service + customer delivery charge). (c) A legitimate rental date change after checkout showed as a mismatch. | `features/customer/cart/master-order.service.ts`, `features/admin/admin-master-orders.component.ts`, `core/integration/master-order-reconcile.ts`, `features/admin/admin-transactions.service.ts`, `features/admin/admin-operations.component.ts` | `addAllocation` adds the allocation to the totals once (idempotent per booking). The admin row uses `payment.amount` and `payment`. Rental rows carry `checkoutChange` (the sum of `modifications`), which reconciliation removes. | `master-order-reconcile.spec.ts`: 2 new tests (paid booking, extended or shortened rental). Live `masterOrders` has 0 allocation records, so no stored data changes meaning. |
| FIA-06 | **Medium** | Decision 7, company refunds page | The policy line shown to companies said early return was "no refund … waiting for a team decision", which contradicts the approved decision 7 (supplier policy, prorated option). | `core/integration/refund-policy.ts` (+ spec, Arabic text in `message-dictionary.ts`) | The text now describes `earlyReturnRefund`: no refund by default, or prorated, with delivery and deposit excluded. | `refund-policy.spec.ts` pins the wording. The i18n check passes. |
| FIA-07 | **Medium** | Admin risks | A failed bookings or deliveries read became `[]` silently, so the risk dashboard showed fewer risks with no warning. | `core/integration/admin-risks.component.ts` | Each failed source now shows a translated warning that its risks are missing. | `tsc`, i18n check |
| FIA-08 | **Medium** | Service booking form | A network or server error in `catalog.getById` rejected `ngOnInit`, so the page stayed on "Preparing the booking form" forever with no error. | `members/dana/components/booking-request-form.component.ts` | The page catches the failure, shows "could not be loaded" and stops loading. | `tsc`, i18n check |
| FIA-09 | **Low** | Admin home | A failed `reports.platform()` was an unhandled rejection, and the page rendered empty with no message. | `features/admin/pages/admin-home/*` | The error is caught and shown. | `tsc`, build |
| FIA-10 | **Low** | Docs/comments | Comments still said decision 10 was open (`cart-checkout.service.ts`, `master-order-reconcile.ts`). | same | Updated to the approved rule. | — |

Other members' files changed in this pass, under the relayed approvals recorded in INTEGRATION-CHECKPOINT §11; each owner should review:
- **Yaqeen:** order, rental, master-order and cart-checkout services
- **Dana:** `booking.service.ts`, the booking request form
- **Sara:** admin home, admin transactions, operations, master orders

## 2. Former remaining findings R-01 … R-06: resolved (second pass, same day)

| ID | Resolution | Files | Verification |
|---|---|---|---|
| R-01 rental pricing | The AI `rentalPrice` and `compareOffers` now call checkout's `rentalDays` and `rentalCost`, the canonical contract that the rental DFD (C08) and the real checkouts charge:<br>• nights, with the end date exclusive<br>• the weekly rate from 7 nights when cheaper, remainder at the daily price<br>• quantity<br>• one deposit per rental line<br>• delivery fee<br>• rounding to 3 decimals<br>`rentOrBuy` reports the checkout total and compares without the refundable deposit. Old AI expectations (60 and 50 JOD, deposit × units, inclusive end day) contradicted checkout. They were replaced with the canonical values, and each changed expectation has a comment saying why. No stored amount changes. | `core/ai/utils/maths.ts`, `core/ai/models/domain.models.ts`, `members/abdallah/ai/ai-product-adapter.ts`, `core/ai/tools/registry.ts`, `features/ai/forms/shopping.ts`, `planning.ts`, `core/ai/tests/unit.spec.ts` | `ai-checkout-consistency.spec.ts`: the real product goes through the real adapter into the AI price, and the result equals `rentalCost` for 5 ranges (1, 3, 7, 10 and 60 nights, 1–12 units). Weekly, deposit, rounding and invalid-date cases are in `unit.spec.ts`. The AI cart proposal amount equals checkout. |
| R-02 availability | One rule, `rentableUnits` (`equipment-calendar.ts`), covers:<br>• the rental window and blocked periods<br>• the real holding statuses<br>• outbound and return transit<br>• overdue units not yet inspected<br>• the preparation buffer<br>The AI availability (tools, shopping and planning forms) uses it, fed with the real delivery dates and product periods. The pages that skipped part of the rule now apply it:<br>• direct rental checkout and rental details (blocked periods)<br>• AI cart proposal (blocked periods)<br>• supplier calendar clash (buffer)<br>No hold expiry exists in the approved rules (decision 23): a pending request holds until accepted, rejected or cancelled. | `core/integration/equipment-calendar.ts`, `ai-cart-proposal.ts`, `equipment-calendar.component.ts`, `features/customer/rentals/rental.service.ts` (`RentalProduct.availability`), `rental-checkout`, `rental-details`, `payment` | `ai-checkout-consistency.spec.ts`: for 8 date ranges, the AI, the real `AvailabilityService` (product details, compare, cart) and `rentableUnits` agree. The ranges cover buffer, outbound transit, overlap, return day, free, blocked and outside the window. `unit.spec.ts` covers transit, the inspection hold, buffer, blocked period, the window and insufficient quantity. |
| R-03 providers | `HOME_PROVIDER_CATEGORIES` is now provided. The 8 real service categories (API ids 1–7 and Delivery 15, read live) link to the existing directory filter `/companies?category=<id>`, and Delivery links to `/companies/delivery-partners`. A missing or inactive row hides the strip. `ADMIN_CONTENT` (ADM-08) is an approved task:<br>• its FAQ half is managed at `/dashboard/admin/ai-knowledge` (AD51, external `faq`)<br>• the storage for static page text is still an open decision (decision 18), so no store was invented<br>The page keeps its "not connected" notice and now links to the FAQ page. DFD AD18 is corrected to 🟡. | `core/integration/home-provider-categories.ts`, `app-integrations.ts`, `admin-content.component.html` | `home-provider-categories.spec.ts`. Browser: the home page renders all 8 links with real ids, no console error. `/companies?category=2` preselects "Food & Catering". (It lists no company: no approved company has `serviceCategoryId` 2 in live data.) |
| R-04 navigation | The admin sidebar has "Inventory review" (Arabic: مراجعة المخزون). The 5 Event Details section links use `routerLink` + `fragment` and scroll in-page instead of reloading the app. No external link was changed. | `layouts/sidebar/sidebar.component.ts`, `event-details.component.html/.ts`, `message-dictionary.ts` | `navigation.spec.ts`: every admin sidebar link has a route, and every admin route is linked. No internal `[attr.href]` remains, and every target section exists. Not clicked with a signed-in admin or customer (no live test accounts). |
| R-05 API errors | One list-read rule (`core/data/api-read.ts`), applied in `MockApiService.list`, `FaqService`, `SupplierRfqService` and `AiAuditService.listSharedForAdmin`:<br>• a 200 with an array is the rows; an empty array is a real empty list<br>• a 404 on a **filtered** list is an empty list<br>• a 404 on an **unfiltered** read is "missing resource / wrong address"<br>• a 200 that is not an array is "invalid data"<br>• network, timeout, 401, 403, 429 and 5xx each get their own translated message<br>"Not configured" (no `faqUrl`/`aiAuditUrl`) is still decided before any request. The Contact page keeps its built-in questions, and the audit page keeps the local copy. | the four files + `message-dictionary.ts` | `api-read.spec.ts` (6 tests) runs every category through the real `MockApiService` and `SupplierRfqService`, plus FAQ "not configured" with no request. Live: all 17 configured resources answered HTTP 200 with an array (GET only). |
| R-06 direct rental checkout | The direct rental payment reuses `MasterOrderService.saveConfirmed`: one checkoutId gives one master order, built from the saved rental pricing (`rentalMasterTotals`).<br>• A retry finds the existing rental and completes a missing master order, never duplicating either.<br>• If the master save fails, the customer is told and the rental is kept.<br>• The payment also checks blocked periods.<br>• On the admin page, transactions with a checkoutId but no master order are labelled "legacy standalone checkouts", not a mismatch.<br>Historical records are untouched. | `payment.component.ts`, `master-order-reconcile.ts`, `admin-master-orders.component.ts`, `page-dictionary.ts`, `message-dictionary.ts` | `direct-rental-master-order.spec.ts` drives the real `PaymentComponent` with the real `MasterOrderService` and reconciliation (3 tests):<br>• one rental, one master, match; no duplicate on a second pay<br>• master failure then retry<br>• blocked period refused |

Other members' files changed in the second pass, under the relayed approvals recorded in INTEGRATION-CHECKPOINT §11; each owner should review:
- **Abdallah:** `ai-product-adapter.ts`
- **Yaqeen:** `rental.service.ts` (`RentalProduct.availability` type only), rental checkout and details pages, `payment.component.ts`
- **Marwa:** Event Details
- **Sara:** sidebar, admin content template, admin master orders
- **Nada:** the `HOME_PROVIDER_CATEGORIES` token is only provided, its file is unchanged
- **Starter owner:** `core/data/mock-api.service.ts`

### Pending-request hold expiry (decision 23 revised by Tariq, 2026-12-09)

Before, a pending rental request held its units until the supplier answered. A supplier who never answered kept equipment reserved forever, even after the rental dates had passed. Now `pendingHoldExpired` in `equipment-calendar.ts` limits a pending hold:
- it lasts 2 days after the request was sent (`PENDING_HOLD_DAYS`)
- it never lasts past the rental start day

Every availability check reads `holdWindow`, so checkout, cart, product pages, supplier approval, the calendar and the AI all release the units on the same day. Records are not modified. The supplier can still accept a lapsed request while units are free, but not on or after its start day (`rental.service.ts`, message msg2.240).

Tests: `pending-hold-expiry.spec.ts` (D23-1…4) covers:
- the boundary days
- the start-day release
- non-expiring statuses
- AI = checkout

On live data on 2026-12-09, rental 6 (pending since 2026-12-06) no longer holds stock. Service-booking slot holds (decision 10) are unchanged: no expiry was decided for them.

### Still open (not independently solvable)

| Item | Why |
|---|---|
| C19 event collaboration (🟡) | Membership is checked in the browser. Server-side enforcement needs a backend, which is outside the approved architecture. |
| AD18 static page text (🟡) | The storage for page text is an open team decision (decision 18). The FAQ half depends on the external `faq` collection. |
| Concurrency (MockAPI) | No atomic stock, exclusive holds, idempotent payment or stale-write rejection without a server. The app re-reads before each write and disables buttons while busy; two tabs can still race. |
| Live data | No approved company has `serviceCategoryId` 2…7 set, so the directory filters list nothing yet. This is data for the company owners, not code. |

## 3. Cross-module integration results

- **DI:** 16 injection tokens checked. One missing provider was fixed (FIA-03); two are left on purpose (R-03). Comments, review links, catalog, contact and event links are provided.
- **Routes:** every `loadChildren`/`loadComponent` target exists. Every `routerLink`/`navigate` literal, sidebar, navbar, notification link and AI page id matches a route.
- **Data:** the master order / child relationship via `checkoutId` is consistent after FIA-05. Bookings use one creation path, so `paymentRequired: true` is set on every new booking.

## 4. Financial consistency results

- **Unknown fees.** Pending delivery fees stay `null` (`bookingDeliveryCharge`, `delivery-cycle`, settlement "held"). Paying is blocked until the fee is quoted.
- **Refunds.** `refundMockPayment` limits every refund to the outstanding paid amount, and the early-return refund is idempotent.
- **Deposits.** Deposits are excluded from revenue (FIA-04) and kept separate in totals, settlement and reconciliation.
- **Master orders.** Master totals reconcile with child orders, rentals and paid bookings (FIA-05).
- **Currency.** Every stored amount is JOD. A converted amount is shown only as "≈" next to the JOD amount and is never stored.
- **AI.** The AI never sets a charged amount: checkout, booking payment and refunds are computed in TypeScript.

## 5. Authorization results

- **Guards.** Signed-out visits to `/cart/payment` and `/dashboard/admin/master-orders` redirect to login with `returnUrl` (browser). The role, category and dashboard guard tests pass (auth suite 225/225).
- **Customer-only writes.** Transaction creation is now customer-only at the service level (FIA-01).
- **Not verified in a browser:** the four roles and eight provider categories were not tested with signed-in accounts, because no authorized live test accounts are available.
- **MockAPI limitation:** every check here is client-side. MockAPI is a public API with no server-side authorization, ownership, status or rate rules. Anyone with the URL can read or write records directly. Guards and service checks guide honest users only.

## 6. AI integration results

- **Tools.** The tools go through the real services: catalog, cart, bookings, events and RFQ. Every write asks the user to confirm, re-checks the signed-in customer and ownership, and reports success only from the saved record (`ai-workspace.service.spec.ts`).
- **Availability.** FIA-02 fixed the false "all free" answers.
- **FIA-01.** This fix also covers the AI paths, because they call the same create methods.
- **Live suite.** See §9.

## 7. End-to-end workflow results

- **Tested with unit and integration tests:** purchase, rental (decision 7/28), service booking with payment (decision 10), mixed checkout and reconciliation (decision 29), RFQ, delivery fee payer, and the REV-10 score. Their rules and services pass with controlled dependencies.
- **Not run in a browser with signed-in accounts:** none of these workflows. No authorized live test accounts are available, and I did not create fake sessions.

## 8. DFD coverage (of 222)

- **Implementation:** **216 ✅, 2 🟡, 4 ⛔, 0 ❌** (counted from the table by script). The fixes did not add cycles. Changing AD18 from ✅ to 🟡 is a correction: its page-text store does not exist.
  - **Partial:**
    - C19 (event collaboration: browser-only membership)
    - AD18 (content management: page-text storage undecided)
  - **External:**
    - C02 (passkey sign-in: Identity Platform plus a passkey OIDC provider)
    - AD27 (`disputes` collection)
    - AD46 (`aiAudit` collection)
    - AD51 (`faq` collection)
- **Verification:**
  - **70 rows** name a specific automated test (64 before; added: 06, 07, O43, AD22, AD37, AD38).
  - Cycles verified end to end in a browser with signed-in accounts: 0 (no authorized live test accounts).

## 9. Regression results (after the fixes)

| Suite | Before | After |
|---|---|---|
| AI offline | 74/74 | **75/75** (R-01/R-02 expectations corrected, transit/buffer/blocked test added) |
| Auth | 225/225 | 225/225 |
| Integration | 158/158 | **185/185** (+27) |
| Booking availability | 29/29 | 29/29 |
| Rentals workflows | 5/5 | 5/5 |
| Abdallah | 273/273 | 273/273 |
| Dana delivery | 7/7 | 7/7 |
| Booking-event links | 2/2 | 2/2 |
| **Offline total** | 773 | **801** |
| AI live (local Ollama + ComfyUI) | 108/108 | 109/109 (measured 2026-12-09, after R-01…R-06) |
| i18n check | OK | OK (0 missing, 100%) |
| `tsc -p tsconfig.app.json` | clean | clean |

**Browser** (dev server on port 4310):
- Home, products (35 products) and services load with no console errors.
- The guards redirect signed-out users.
- Arabic switches to `dir="rtl" lang="ar"` with translated text, and switching back gives `ltr`.

**Production build:** success, initial bundle **778.94 kB** raw / 204.63 kB transfer (was 775.50 kB before the audit). No budget warning, and the budget was not changed.

## 10. Remaining external dependencies (genuine)

- `disputes`, `aiAudit` and `faq` MockAPI collections (404 today; the pages say "not set up")
- a trusted passkey provider
- an approved Delivery provider company and an active contract
- authorized live test accounts for the four roles and eight provider categories

Steps for each: EXTERNAL-ACTIVATION.md.

## 11. Final Git status

See the summary at the end of this pass:
- Branch `feature/tariq-phases-01-10`, everything uncommitted.
- New files: `core/integration/paid-revenue.ts`, `paid-revenue.spec.ts`, `customer-transactions.spec.ts`, this report.
- `.claude/launch.json` gained an `angular-audit` entry (port 4310), so the audit server does not take port 4200.
