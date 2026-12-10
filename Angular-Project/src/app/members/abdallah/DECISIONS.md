# Decisions needed for Products & Inventory (Abdallah)

Written for the team after the end-to-end verification of 9 Dec 2026. Each decision says what is being asked, what exists today, the options, a recommendation, who must approve, and what is already prepared so work can start the day it is approved. Nothing here is implemented against a shared contract or live MockAPI data. QR tracking (`INV-05`) and the AI packages (`AI-PROD-01` to `AI-PROD-05`) stay postponed and are not part of this document; the QR proposal remains in [PROPOSALS.md](PROPOSALS.md).

## Where every task stands (10 Dec 2026, after merging main and the re-evaluation)

Approvals recorded in `docs/BUSINESS-RULES.md` were given **by Tariq on 9 Dec 2026** (recorded as his approval, not a team or instructor approval). "Done" below means built, merged and covered by the focused tests; nothing was run signed in on a real account.

| Task | Status | Evidence | Still needs |
|---|---|---|---|
| `CAT-01` categories | Done | `CategoryService`, `listProviderCategories()` | - |
| `CAT-03` Delivery category | **Done** | Live row id 15, `kind: 'service'`, slug `delivery` (Tariq's migration). My helper and docs use the same slug since this pass. | - |
| `PROD-01` products and availability periods | **Done, approved by Tariq (decision 28)** | The `availability` block (window, blocked days, `bufferDays`) is on `products`; every availability check uses one rule (`core/integration/equipment-calendar.ts`), including Yaqeen's checkout. | Team confirmation of decision 28 |
| `PROD-02` to `PROD-09` listing, details, compare, manage, admin status, picker, statistics | Done | Pages under `members/abdallah`; this pass unified the stock rule (`core/services/offer-stock.ts`) | - |
| `SRCH-01` Advanced Search | **Done on my side** | `SearchService.searchAll` reads products, services (published, approved companies) and companies (Tariq's provider) and sorts them together; the search section shows services, venues and catering; the listing links to Advanced Search. A provider registered with `SEARCH_PROVIDERS` replaces the built-in source of its kind. | Dana (`SRCH-02`) and Tariq (`SRCH-03`) may register providers; the page owner decides whether to call `searchAll` for one combined list |
| `INV-01` to `INV-04` inventory, stock service, alerts, conflicts | **Done, now on the shared hold rule** | Reserved counts, the rental-stock floor and the conflict list use the same hold windows as availability (pending expiry, transit, buffer); an overdue rental keeps its units in the floor. Rental stock is **not** decremented: availability is calculated from rentals. | - |
| `O19` stock adjustment history | Done in code | `products.stockAdjustments`, reason, apply-once request id, history dialog | Team approval of the field. Order and rental code should pass a request id to `StockService` (CROSS-TEAM-ISSUES.md) |
| `INV-05` QR and unit tracking | **Done on my side** | `products.tracking`, derived codes, QR labels, lookup, `freeUnitCodes()` (the codes to offer for a rental period). Tariq added `unit-history.ts` on top. | Yaqeen records `unitCodes` at hand-over (patch in PROPOSALS.md). Until then lookups say "no recorded movement". A phone or independent QR reader has not decoded a label (no decoder available) |
| `INV-06` condition records | **Done on my side** | One vocabulary; Inventory offers the listing update after a worse return | Yaqeen records `returnCheck.conditionBefore` at hand-over (patch in PROPOSALS.md) |
| `PROD-12` equipment packages | **Done** | Stored as `products` records with `isPackage`; Tariq's customization (C14, `package-customize.ts`) is built on this shape | Team confirmation of decision 29 for the stored shape; a package discount still needs Nada and Yaqeen |
| `IMG-01` image management | Done except one adoption | Decision (external links, placeholder), `SafeImageComponent` used on four pages | Starter owner: move the two components to `shared/` and import `ImageUrlFieldComponent` in `company.module.ts` so Manage Products can use it |
| `INT-03`, `QA-02`, `QA-09` | Built and re-checked this pass | Focused tests, production build, browser check with fixtures | - |
| `AI-PROD-01` to `AI-PROD-05` | Built; category mapping fixed this pass | The adapter now gives the engine its own category words | Verified only with a stand-in model (see `ai/README.md`) |

**Approvals still open** (nothing below is in live data; every product field is optional): `products.stockAdjustments` (O19), `products.tracking` (INV-05), the stored package shape (decision 29), and team confirmation of decisions 28 and 29, which only Tariq has approved.

**Package behaviour.** A package is a `products` record with `isPackage: true`, empty `sale`, `rental` and `stock`, and the list of components. It stores no price and no stock: both are calculated from the components exactly as the checkout charges them (no package discount). `ProductService.list()` and `listByCompany()` no longer return packages; `listPackages()` and `listPackagesByCompany()` do, and `getById` still returns one. A package is available only while every component is published and in stock; archiving a component warns the company. Customers add the components to the cart as ordinary lines, so the cart and checkout are unchanged.

## 0. A blocker found in testing that is not in my scope (RESOLVED: Tariq registered the providers in `core/integration/app-integrations.ts`)

**A customer cannot check out a cart that contains a rental.**

- `members/nada/cart/cart-catalog.service.ts` marks every rental line as *unverified* unless the injection token `ENSEMBLE_RENTAL_AVAILABILITY` has a provider. The cart then shows "Checkout is available after all prices and rental dates are verified." and disables "Continue to checkout".
- Yaqeen already exports the provider: `RENTAL_AVAILABILITY_PROVIDER` in `features/customer/rentals/availability.service.ts` ("the app provider owner can register this"). **Nothing registers it.** `app/app.module.ts` has `providers: [provideHttpClient()]` only.
- Seen in the browser: a cart with a purchase line and a rental line stayed blocked; after removing the rental line the same cart went through checkout and payment. Renting directly from "Rent now" (`/rentals/new/:productId`) works because it does not use the cart.
- **Fix (one line, not mine):** add `RENTAL_AVAILABILITY_PROVIDER` to the `providers` of `AppModule`. Owner: the Starter owner (root providers), with Nada and Yaqeen confirming. Until then the cart rental path, and therefore any equipment package rented through the cart, is blocked.

## 1. `CAT-03`: Delivery provider category (resolved)

The row exists in the live data (id 15, `kind: 'service'`, slug `delivery`), created by Tariq with his approval. Nothing is left for me to propose. Details and the one-slug rule: [MOCKAPI-PRODUCTS-CATEGORIES.md](../../../../../docs/MOCKAPI-PRODUCTS-CATEGORIES.md#delivery-category-cat-03).

## 2. `PROD-12`: equipment package storage and UI

**Ask:** answer open decision 29 for **equipment-only** packages (where they are stored), and approve the UI.

**What exists today.** A tested engine (`products/package-rules.ts`): validation, sale and rental price exactly as the checkout charges them, whole-package availability from stock, rentals on the dates and the cart, cargo totals, and ordinary cart lines per component. Nothing is stored and there is no screen. The engine never stores a price or stock, so a package cannot drift from its products.

**Storage options**

| | Option | Verdict |
|---|---|---|
| 1 | A record in `products` with `isPackage: true` and `package.items[{ productId, quantity }]`; `ProductService.list / listByCompany / getById` hide packages unless asked; a new `listPackages()` returns them. | **Recommended.** 14 resources stay; the products URL is only used inside `ProductService`, so no page sees a package by accident. |
| 2 | `services.packages` (Dana) | No: it is for services and it is her resource. |
| 3 | A 15th resource `packages` | Cleanest, but breaks "exactly 14 resources". Needs the team and the Starter owner. The fallback. |
| 4 | `companies.packages` (Tariq) | No: mixes two owners. |

**UI after approval.** Manage Products gets a Packages tab: choose products from the company's own list, quantities, name, photo link, publish or draft, live price and availability preview from the engine. The public listing shows a "Package, N items" card; Details shows the components, sale or per-day price for the chosen dates, packages free, and cargo; "Add" puts the component lines in the cart. A component that is archived, suspended or deleted makes the package unavailable (and the archive dialog lists the packages it would break).

**Not included without more approvals:** a package discount (the checkout prices each component on its own; it needs a `packageId` on the cart line from Nada and a repricing step from Yaqeen) and cart grouping.

**Approvals.** Team (storage). Sara decides who moderates packages (her admin product list reads through `ProductService.list`). **Depends on section 0** for packages that are rented through the cart. About two days of work once approved.

## 3. `INV-06`: equipment condition tracking

**Ask:** approve that the app records the condition at hand-over, and that the company can update a product's condition after a worse return.

**What exists today.** `products.condition` (`new, like_new, good, fair`); Yaqeen's `rentals.returnCheck { conditionBefore, conditionAfter, damageCharge, notes }`. `conditionBefore` is created empty and nothing in the app writes it (the values in live data were typed into MockAPI by hand). Three spellings meet (`like_new`, `Like new`, `Damaged`).

**Proposal** (details in [PROPOSALS.md](PROPOSALS.md#inv-06-condition-records-before-and-after-a-rental)):
1. One vocabulary: `core/services/condition.ts` reads every spelling and compares before with after. **Done and tested.**
2. When the company marks a rental `delivered`, the form pre-fills the product's condition and the company confirms it. It is saved in the existing `returnCheck.conditionBefore`, so **no schema change**. (Yaqeen's screen.)
3. The return screen shows before next to after and flags "worse" (Yaqeen's screen; the charge rule stays his, `RENT-11`).
4. After a worse return, a one-click "Update the product's condition". **Done (9 Dec 2026), on the Inventory page**, which already reads the company's rentals: it uses only existing fields (`rentals.returnCheck.conditionAfter`, `delivery.actualReturnDate`, `products.condition`), so no contract changes. Only the latest return of the last 30 days counts (an older one may have been repaired since), and only when it is strictly worse than the listing; "Damaged" is proposed as `fair`, never `damaged`; the product is read again before the one-field write; once accepted the flag disappears. It writes nothing until the company clicks.
5. Photos are later and follow `IMG-01`.

**Approvals.** Team (the app fills `conditionBefore`); Yaqeen for steps 2 and 3. Step 4 is mine and done. Without step 2 the flag compares the *listing* with the return, not the hand-over with the return, which is what the proposal said it would do.

## 4. `IMG-01`: shared image component

**Ask:** approve adding two small shared components to `shared/` (Starter owner owns `shared/`), and decide how photos are stored (open decision 13).

**What exists today.**
- Product photos are external links: `images: [{ url, alt }]`, at most 8, checked with `http(s)://` in `product-record.ts`. Company logos and galleries (Tariq) and service photos (Dana) are also links.
- The link check lives in `product-record.ts` (mine); other owners handle their own links. Handling of a photo that does not load differs by page: the product card and Details hide a broken photo, Manage Products' preview and the company gallery do not, and Compare did not either (fixed on my side in this round).
- MockAPI stores text only, so photos cannot be uploaded to it.

**Storage options**

| | Option | Verdict |
|---|---|---|
| A | External image links (today) | **Recommended** as the rule. Simple, no key, nothing stored in MockAPI. Links can break. |
| B | A fixed set of demo images in `assets/` as the fallback | **Recommended as the fallback** when a link is missing or broken. |
| C | Upload to an external host | Needs an API key in the browser. Not allowed by our rules. |
| D | Base64 inside the record | Not recommended: MockAPI record size and slow lists. |

**Proposed shared components** (Starter owner approves, then every owner can adopt):
- `app-safe-image`: `src`, `alt`, optional aspect ratio and fallback text; lazy loading, `referrerpolicy="no-referrer"`, a placeholder when the link is empty or fails, correct alt handling.
- `app-image-url-field`: an editable list of links with the shared validation (`http(s)` only, the maximum count), a preview that uses `app-safe-image`, and the shared form-error style.

**Approvals.** Starter owner (`shared/`), team (decision 13). **Mine after approval:** move Manage Products, Details, Compare, the listing card and the picker onto them, with tests; about one day. Tariq and Dana adopt in their own files if they wish.

## 5. Remaining dependencies on other team members

| Member | What is needed | Why |
|---|---|---|
| **Starter owner** | Register `RENTAL_AVAILABILITY_PROVIDER` in `AppModule` (section 0); approve the `shared/` image components (section 4). | Cart rentals are blocked; `IMG-01`. |
| **Tariq** | Provider category on `companies`, category guards and routing (`AUTH-09` to `AUTH-11`, `COMP-09`, `COMP-10`), using `providerCategories`. | `CAT-03` and Delivery accounts. |
| **Dana** | Keep services on `serviceCategories`; build `DEL-03` to `DEL-10` on `cargoForLines` (vehicle load, manual quote when `needsManualAssessment`). `DEL-04`, `DEL-07`, `DEL-08` stay hers unless the team reassigns them. | `CAT-03`, `PROD-11`. |
| **Yaqeen** | Let `getRentalProduct` accept archived products when approving a pending rental (then my archive hold can go); fill `conditionBefore` at hand-over (`INV-06`); store a cargo snapshot on shipments (`DEL-01`). | `PROD-10`, `INV-06`, `PROD-11`. |
| **Nada** | Optional `packageId` on `CartLine` for grouping and a discount; nothing else. | `PROD-12`. |
| **Sara** | Add `delivery` to her `kinds` list if needed; decide moderation of packages in the admin product list. | `CAT-03`, `PROD-12`. |
| **Marwa** | Nothing. The item picker works with Products (tested) and hides archived products. | none |
| **Team** | Decision 28 (availability periods on products), decision 29 (packages), decision 13 (photos), decision 9 (two stock pools, which `INV-04` assumes), and companies entering real weights and sizes (nothing is invented). | open decisions |

## 6. `O19` stock adjustment reason (blocked: contract change needed)

**Ask:** record why a stock number was changed, and make sure one adjustment is applied only once (Equipment DFD, cycle O19: "record reason; adjustment applied once; conflict: stop").

**What exists today.** The approved contracts have an append-only history only for *status* changes (`statusHistory` on users, companies, orders, rentals and bookings; `StatusHistoryEntry` in `SET-05`). `products` has no history and the 14 resources cannot grow. Nothing stores a stock adjustment or a request id. A notification is a message to a person, not a record, so it is not an audit. What the code does today: `StockService` re-reads the product right before every write, refuses to go below zero, refuses to lower rental stock below active rentals, and the form disables Save while saving. MockAPI cannot make two requests atomic (a documented limit), so "applied once" cannot be guaranteed.

**Required contract change (needs team approval).** An optional, append-only `products.stockAdjustments` array, the same shape idea as `statusHistory`:
```json
{ "at": "2026-12-09T10:00:00Z", "byUserId": "5", "pool": "sale", "from": 10, "to": 8, "reason": "Two chairs damaged in storage", "requestId": "adj-5-1760000000000" }
```
`requestId` is created once per click and checked against the last entries, so a repeated click or retry is ignored. The reason would be required in Inventory's "Update stock" (and the stock fields would leave the product form, as the DFD says "stock adjustments use cycle 19"). Order and rental stock moves (confirm, cancel, return) would append their own entries with the order or rental id as the reason. Alternative: a separate `stockLog` resource, which breaks "exactly 14 resources". **Not implemented.**

## 7. Suggested order of decisions

1. Section 0 (one line, unblocks every cart with a rental).
2. `CAT-03` (smallest, unblocks Tariq).
3. `IMG-01` and decision 13.
4. `PROD-12` storage (decision 29), then `INV-06`.
