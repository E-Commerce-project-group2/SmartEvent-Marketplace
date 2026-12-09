# Decisions needed for Products & Inventory (Abdallah)

Written for the team after the end-to-end verification of 9 Dec 2026. Each decision says what is being asked, what exists today, the options, a recommendation, who must approve, and what is already prepared so work can start the day it is approved. Nothing here is implemented against a shared contract or live MockAPI data. QR tracking (`INV-05`) and the AI packages (`AI-PROD-01` to `AI-PROD-05`) stay postponed and are not part of this document; the QR proposal remains in [PROPOSALS.md](PROPOSALS.md).

## Team approval checklist (what is in the code but not yet approved)

**Nothing below is in live MockAPI data. Every field is optional; records without them behave as before. The branch must not be merged into main until the team approves these.**

| # | Change | Approver | If not approved |
|---|---|---|---|
| 1 | `products.availability` `{ from, to, blocked[] }` (decision 28) | Team, Yaqeen (checkout patch) | Remove the section in Manage Products; the checks stay inert |
| 2 | `products.stockAdjustments[]` (O19) | Team | Inventory still works but cannot keep history |
| 3 | `products.tracking` `{ prefix, first, count }` (INV-05) | Team | Hide the "Unit codes" section |
| 4 | `products.isPackage` and `products.package.items[]` (decision 29) | Team, Sara (moderation), Nada (optional `packageId`) | Hide the Packages tab |
| 5 | Delivery category row: `kind: 'service'`, slug `delivery-logistics` | Tariq confirms the final slug; the owner posts it | Not posted; the code finds it by slug or by a `delivery` kind |
| 6 | Root providers (`RENTAL_AVAILABILITY_PROVIDER`, `ENSEMBLE_COMMENTS`, `ENSEMBLE_REVIEW_LINKS`) | Starter owner | Cart rentals stay blocked, comments stay empty, ratings never update |

**Package behaviour (item 4).** A package is a `products` record with `isPackage: true`, empty `sale`, `rental` and `stock`, and the list of components. It stores no price and no stock: both are calculated from the components exactly as the checkout charges them (no package discount). `ProductService.list()` and `listByCompany()` no longer return packages; `listPackages()` and `listPackagesByCompany()` do, and `getById` still returns one. A package is available only while every component is published and in stock; archiving a component warns the company. Customers add the components to the cart as ordinary lines, so the cart and checkout are unchanged.

## Status of every task of Abdallah after the full-scope pass (9 Dec 2026)

| Task | Built (local, in code) | Still needs |
|---|---|---|
| `CAT-03` Delivery category | Delivery stays a **service** category (`kind: 'service'`, slug `delivery-logistics`); `CategoryService.listProviderCategories()`; pure rules and tests that accept either form | The row is posted only with approval (payload in the contract doc, with `kind: "service"`). A separate `kind: 'delivery'` only if Tariq explicitly approves it. |
| `INV-05` QR tracking | `products.tracking` range, derived unit codes, a dependency-free QR encoder, printable labels, code lookup (typed, or camera where the browser has `BarcodeDetector`) in Inventory | Team approval of the field. Yaqeen: `rentals.unitCodes` and the scan at hand-over and return (patch text in PROPOSALS.md). The QR image is checked against the standard's test vectors, **not yet decoded by an independent reader** (see verification). |
| `INV-06` Condition records | One vocabulary; "set the listing to the returned condition" in Inventory | Yaqeen's hand-over form fills `returnCheck.conditionBefore` (exact patch in PROPOSALS.md). |
| `PROD-12` Equipment packages | Storage as `products` records with `isPackage`; Packages tab in Manage Products; package page (price, dates, availability, cargo); packages on the listing; component archive warning | Team approval of decision 29. A package discount needs Nada's `packageId` and Yaqeen's repricing. Cart rentals need the provider in section 0. |
| `O19` Stock adjustment history | `products.stockAdjustments`, required reason, apply-once request id, history dialog, automatic lines for orders and rentals; stock numbers that are already set are no longer edited in the product form | Team approval of the field (section 6). |
| `IMG-01` Image management | Decision: external links plus a placeholder; one link rule; `SafeImageComponent` (Details, Compare, packages); `ImageUrlFieldComponent` (built, not yet used) | Starter owner: move both to `shared/`; the module of Manage Products must import the field (one line, PROPOSALS.md). |
| `PROD-01` Availability periods | `products.availability`; enforced in `checkRent` (Details, packages), the date filter, Compare; edited in Manage Products | Team approval (decision 28). Yaqeen's checkout and `AvailabilityService` do not read it yet (one-line patch in PROPOSALS.md), so a periods violation is stopped on the product pages but not by his checkout. |
| `SRCH-01` Advanced search | Product section with filters and sort (done earlier); `SearchProvider` contract and `SearchService.searchAll` with one sort across kinds | Dana (`SRCH-02`) and Tariq (`SRCH-03`) register their providers; the page can then call `searchAll`. |
| `AI-PROD-01` to `AI-PROD-05` | All five built | See "AI verification" in `ai/README.md`: what ran for real and what did not. |

## 0. A blocker found in testing that is not in my scope

**A customer cannot check out a cart that contains a rental.**

- `members/nada/cart/cart-catalog.service.ts` marks every rental line as *unverified* unless the injection token `ENSEMBLE_RENTAL_AVAILABILITY` has a provider. The cart then shows "Checkout is available after all prices and rental dates are verified." and disables "Continue to checkout".
- Yaqeen already exports the provider: `RENTAL_AVAILABILITY_PROVIDER` in `features/customer/rentals/availability.service.ts` ("the app provider owner can register this"). **Nothing registers it.** `app/app.module.ts` has `providers: [provideHttpClient()]` only.
- Seen in the browser: a cart with a purchase line and a rental line stayed blocked; after removing the rental line the same cart went through checkout and payment. Renting directly from "Rent now" (`/rentals/new/:productId`) works because it does not use the cart.
- **Fix (one line, not mine):** add `RENTAL_AVAILABILITY_PROVIDER` to the `providers` of `AppModule`. Owner: the Starter owner (root providers), with Nada and Yaqeen confirming. Until then the cart rental path, and therefore any equipment package rented through the cart, is blocked.

## 1. `CAT-03`: Delivery provider category

**Ask:** approve the Delivery category as the eighth service-provider category, and approve the shared-contract change it needs.

**What exists today.** 14 `categories`: ids 1 to 7 are `kind: 'service'` (venue, catering, planning, decoration, photography, sound and lighting, and id 7 "Transport, Delivery & Setup Services"), ids 8 to 14 are product categories. Delivery of contracted orders is not represented. Companies only have four `businessTypes`, registration has no category choice, and `roleGuard` checks the role only.

**Proposal** (full record and rules in [MOCKAPI-PRODUCTS-CATEGORIES.md](../../../../../docs/MOCKAPI-PRODUCTS-CATEGORIES.md#proposed-extension-delivery-category-cat-03)):
- one new `categories` row, slug `delivery-logistics`, `kind: 'delivery'`, sort order 8;
- category 7 stays as it is: it is event transport and installation, which the revision keeps separate from delivering contracted orders;
- `Category.kind` gains the value `delivery`; ids 1 to 14 are unchanged.

| Option | Notes |
|---|---|
| A. `kind: 'delivery'` (**recommended**) | Delivery never appears in service lists, and Tariq's guards get a clean key. Needs the shared type to gain one value. |
| B. `kind: 'service'` plus the slug | No contract change, but Delivery shows up in every service category list and Dana's service form. |

**Approvals.** Team (shared contract). **Needed from others:** Tariq stores the chosen category on the company (`AUTH-09` to `AUTH-11`, `COMP-09`, `COMP-10`); Dana builds the delivery pages (`DEL-03` onward) on `serviceCategories`; Sara adds `delivery` to the Manage Categories `kinds` list only if the admin should create delivery categories; Nada shows the eight (`HOME-04`).

**Ready now.** `core/services/provider-categories.ts` and its tests. After approval: add `listProviderCategories()` to `CategoryService` (one line), extend the `kind` type, then POST the row (with the owner's go-ahead). About half an hour of work.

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
