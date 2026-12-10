# Abdallah's service contracts and integration

Products, categories, stock, search and product statistics. The resource fields are in [docs/MOCKAPI-PRODUCTS-CATEGORIES.md](../../../../../docs/MOCKAPI-PRODUCTS-CATEGORIES.md). Tests: `node src/app/members/abdallah/tests/run.mjs` from `Angular-Project`.

## Product statistics feed (`PROD-09`)

For dashboards and reports. Defined in `core/services/product-stats.ts`; `ProductStatsService` reads a company's products, orders and rentals and calls it.

```ts
const { stats, top, summary } = await productStats.forCompany(companyId, { limit: 5, since: '2026-12-01' });
const top5 = await productStats.topRequested(companyId, 5);
// Pages that already hold their own orders and rentals can skip the service:
const rows = buildProductStats(products, orders, rentals, { companyId, since });
const best = topRequested(rows, 5);
```

| Field of a row | Meaning |
|---|---|
| `requests`, `orderRequests`, `rentalRequests` | Orders that are not cancelled, and rentals that are neither cancelled nor rejected. The same rule as the transaction reports (`transaction-report-data.service.ts`), so a request still waiting for the company counts. |
| `unitsRequested` | Units ordered plus units requested for rent. `topRequested` sorts by it, then by `requests`, then by name. |
| `unitsSold` | Units on confirmed, shipped, delivered and completed orders. |
| `unitsRentedNow` | Units on delivered or overdue rentals. |
| `rentalUnitDays` | Quantity times days (end date minus start date) on rental requests. |
| `stockForSale`, `stockForRent`, `outOfStock`, `lowStock` | Current stock of the pools the product offers. Low stock means some stock but a pool at 3 units or fewer. |

`since` keeps orders created, and rentals starting, on or after that day (`YYYY-MM-DD`). Money is not part of this feed; revenue is `ORD-10` (Yaqeen). `summarize(rows)` returns the totals. The Inventory page shows the top five.

## Stock and low-stock alerts (`INV-02`, `INV-03`)

- `StockService.reduce(id, 'sale', units)` and `restore` change one pool and re-read the product first; the other pool is never touched. `StockService.set` is used by the Inventory page.
- Low-stock alerts use the `low_stock` entry of the notification catalogue ([sara/INTEGRATION.md](../sara/INTEGRATION.md)): `Low stock · {product name} has {n} available for sale.` to the company owner (`companies.ownerUserId`), link `/dashboard/company/inventory`, `relatedRef { type: 'product' }`. A pool alerts once when it falls to 3 units or fewer and once more when it runs out; rising stock or staying low never repeats it. Direct edits in Manage Products do not alert, because the owner typed the number.
- Order approval: Yaqeen's `OrderService.updateCompanyStatus` checks sale stock and then calls `StockService.reduce`, which refuses to go below zero.

## Sale and rental conflicts (`INV-04`)

`core/services/inventory-conflicts.ts` (pure functions) finds where one pool can no longer cover what customers were promised from it. The pools stay **separate** (open decision 9, proposed default): a sale never takes a rental unit and a rental never takes a sale unit, so the conflict is a pool that is short, or a pool the product no longer offers.

| Code | Level | Meaning |
|---|---|---|
| `rent-over-active` | error | Active rentals (pending, approved, delivered, overdue) need more units at the same time than `stock.forRent`. Back-to-back rentals do not add up; overdue ones hold their units until returned. |
| `rent-not-offered` | error | The product is no longer for rent but rentals are still active. |
| `sale-not-offered` | error | The product is no longer for sale but orders are still waiting for the company. |
| `sale-over-waiting` | warning | Orders waiting for the company (`placed`) need more units than `stock.forSale`. Confirmed orders already left the pool (decision 24), so they never count. |
| `pool-not-offered` | warning | Units are counted in a pool the product does not offer. |
| `flat-fields` | warning | `quantity` or `availableQuantity` disagree with the two pools. |

- **Inventory page:** each product lists its conflicts, with a "Need attention" count and filter. While orders or rentals cannot be read, no conflict is shown (the counts show a dash).
- **Manage Products:** a product cannot stop being for rent while rentals are active, or stop being for sale while orders wait (`offerChangeError`). If the orders and rentals cannot be read, the offer type does not change.
- **Stock correction:** lowering rental stock below what active rentals need is refused (`StockService.set`). Lowering sale stock below the waiting orders is only a **note**, because the owner may truly have fewer units.
- **For Yaqeen:** `updateCompanyStatus` and `RentalService.updateStatus` already re-check stock before confirming or approving; nothing is needed from you. These helpers only read your orders and rentals.
- **Live data today:** product 5 "Reception Desk" (sale only) has active rentals and 20 units waiting against no stock, so it shows both errors. That is test data, not a code fault.

## Edit safety and Compare dates

- **Stale update guard (`O13`).** Manage Products re-reads the product before saving. If a field the form edits (stock after an order was confirmed, a suspension, an edit in another tab) changed since the form opened, the save is refused until the seller clicks "Load the latest version". The newest copy is the base of the saved record. MockAPI cannot reject a stale update itself, so two saves in the same instant can still collide.
- **Compare with dates (`PROD-05`).** Compare Products takes an optional start date, end date and quantity and adds availability (`AvailabilityService.availableUnits`) and the cost (`rentalCost`, with delivery and deposit, as the cart checkout charges it). Nothing is written.

## Condition after a worse return (`INV-06` step 4)

Inventory shows, on a product whose latest return (last 30 days) was recorded worse than the listing's condition, "Returned fair on <date>; the listing says like new" and a button that sets the listing's `condition` to that grade ("Damaged" becomes fair). It reads Yaqeen's `returnCheck.conditionAfter` and `delivery.actualReturnDate` and changes none of his files or fields. `conditionBefore` stays unfilled until step 2 (his screen).

## AI in the product pages (`AI-PROD-01` to `AI-PROD-05`)

Price advice, meaning and photo search, the seller assistant, the condition checker and the image enhancer are built on the shared `AiService` (nothing in `core/ai` or `features/ai` changed) and live in `ai/`; see [ai/README.md](ai/README.md). For other owners: nothing is required and no shared file was changed; the pages that use AI are Manage Products and the Products listing, both mine. AI suggestions change a form only on the seller's click, and Search by meaning can be used by guests. AI runs only where Ollama and ComfyUI run (the developer's computer).

## Equipment packages (`PROD-12`, engine only)

`products/package-rules.ts` prices and checks a package (a list of `{ productId, quantity }`) with the same rules as single products: `checkPackageBuy`, `checkPackageRent`, `packageCargo`, `packageCartLines`. A package becomes ordinary cart lines, one per component, so **Nada's cart and Yaqeen's checkout need no change**, and there is no package discount (they price per component). Where a package is stored is a proposal: see [PROPOSALS.md](PROPOSALS.md#prod-12-equipment-packages). Until it is approved nothing in the running app uses the engine.

## Cargo details for delivery (`PROD-11`)

`core/services/cargo.ts` (pure functions, no Angular, no MockAPI, no new service) turns the cargo details of a product into what the delivery module needs. Call it with the products you already read through `ProductService`.

```ts
const product = await products.getById(order.items[0].productId);
const one = cargoFor(product, 1);                       // one unit: weight, sides, volume in m3
const load = cargoForLines(order.items, productsOfOrder);   // a whole order; for a rental pass [{ productId, quantity }]

load.totalWeightKg;        // kg, null when anything is missing
load.totalVolumeM3;        // m3, sum of the unit boxes (upper bound)
load.heaviestPieceKg;      // the heaviest single piece
load.longestSideCm;        // the longest side of any single piece
load.needsManualAssessment // true: ask for a manual assessment, do not price or load-plan from the numbers
load.problems;             // why, e.g. "Lounge Sofa: Missing: weight."
```

| Stored on the product (one unit) | Meaning |
|---|---|
| `specs.weight { value, unit: 'kg' }` | Weight of one unit. Optional. |
| `specs.dimensions { width, depth, height, unit: 'cm' }` | Size of one unit. `depth` is the length. 0 means not entered. |

Totals are never stored: the **quantity** comes from your line. Units are fixed (kg, cm). A missing figure gives `null`, never a guess. The live catalog has no weights yet, so for now every product is "manual assessment" until the companies enter them (or the team approves a data fill-in).

- **Dana (`DEL-06`, `DEL-07` vehicle load and availability, `DEL-04` if it is assigned to Abdallah):** use `totalWeightKg`, `totalVolumeM3`, `heaviestPieceKg` and `longestSideCm` to match a shipment with a vehicle, and route `needsManualAssessment` to a manual quote. Vehicles, availability and pricing stay with you.
- **Yaqeen (`DEL-01` shipment integration, `DEL-02` return):** orders and rentals carry only a name and image snapshot, so cargo is looked up by `productId`. A product edited after the order would change the numbers: store a `cargoSnapshot` (the `OrderCargo` result) on the shipment when you create it. That field is yours; it is not added here.
- **Nada (`CART-08` delivery cost):** the same function works on cart lines (`{ productId, quantity }`).

## Archived products (`PROD-10`)

A product with `status: 'archived'` is off the market but not gone. For other owners:

- **Yaqeen (orders, rentals):** keep resolving `productId` as before. `ProductService.getById` still returns archived products, so Order Details, Rental Details, Manage Orders and Manage Rentals work unchanged, and `StockService.reduce / restore` still move the stock. New rentals and checkout are already refused because they require `published`. **One conflict for Yaqeen:** `RentalService.updateStatus` approves a pending rental only if `getRentalProduct` finds the product, and that requires `published`, so a pending request on an archived product can only be rejected. Until `getRentalProduct` accepts archived products for that check, Manage Products refuses to archive while a request is pending (`archiveBlockedByRentals`); approved, delivered and overdue rentals and all orders carry on.
- **Nada (cart, home, reviews):** `toCartProduct` returns null for an archived product, so a cart line shows "no longer available"; checkout refuses it. Old reviews stay on the product.
- **Sara (admin, reports):** the admin product list can filter `archived`; there is no admin action on it. `buildProductStats` marks rows with `archived` and never flags them, so reports can count them as history.
- **Rule helpers:** `core/services/product-archive.ts` (`archiveError`, `restoreError`, `archiveImpact`, `deleteBlocker`). Statuses are never changed by the Edit form.

## Provider categories (`CAT-03`, proposal)

`core/services/provider-categories.ts` gives the eight service-provider categories: the seven service categories plus Delivery (`kind: 'delivery'`). Delivery is a category, not a fifth role, and it stays separate from category 7 "Transport, Delivery & Setup Services" (event transport and installation).

```ts
const rows = await categories.list();
providerCategories(rows);   // what a provider can pick at registration (8 once Delivery exists)
serviceCategories(rows);    // what a bookable service can use: never Delivery
deliveryCategory(rows);     // the Delivery row, or null while it is not in MockAPI
```

The new `kind` value and the 15th row are a **proposal** until the team approves the shared contract; the record is in [MOCKAPI-PRODUCTS-CATEGORIES.md](../../../../../docs/MOCKAPI-PRODUCTS-CATEGORIES.md#proposed-extension-delivery-category-cat-03). Until the row exists, `providerCategories` returns seven. Tariq (`AUTH-09` to `AUTH-11`) and Dana (`DEL-03` onward) read the list; they do not need to change anything here.

## Search and cart hand-over

- `SearchService.searchProducts(query)` and `filterProducts()` (`core/services/product-search.ts`): text, category, company, price range, offer type, location, condition, rating, in-stock and sort (newest, name, price, rating, popular). `ofApprovedCompanies()` hides products of companies that are not approved.
- Services, venues and catering join Advanced Search through Dana's `SRCH-02`, and companies through Tareq's `SRCH-03`; this folder only provides the product results (`SRCH-01`).
- `toCartProduct(product)` (`products/cart-product.ts`) is the product as Nada's cart needs it.

## Full-scope pass (9 Dec 2026): what other owners can rely on

- **`ProductService.list()` no longer returns packages.** A package is a `products` record with `isPackage: true` (`PROD-12`). Anything that must see packages calls `listPackages()`. `getById` still returns them.
- **Optional fields on `products`** (`availability`, `stockAdjustments`, `tracking`, `isPackage`, `package`): see [the contract doc](../../../../../docs/MOCKAPI-PRODUCTS-CATEGORIES.md#proposed-optional-fields-on-products-full-scope-pass-9-dec-2026). Records without them are unchanged.
- **`StockService.set / reduce / restore`** take an optional last argument `{ byUserId, reason, requestId }`. Callers that do not pass it still work: the change is recorded with an automatic reason ("Units taken by a confirmed order", and so on).
- **`checkRent`** (and so Details, packages and the cart helpers that use it) now also refuses dates outside `products.availability`.
- **`ProductService.updateRating(id, average, count)`** writes the approved fields `rating: { avg, count }` and `reviewCount`. `ReviewService` keeps the aggregation and calls this (through `ENSEMBLE_REVIEW_LINKS.updateRating`, whose provider the root still has to register); the method only validates the two numbers (count a whole number of 0 or more, average 0 to 5, no average without reviews) and reads the product first.
- **`SEARCH_PROVIDERS` and `SearchService.searchAll`** (`SRCH-01`): providers for services and companies register with `{ provide: SEARCH_PROVIDERS, multi: true, useClass: … }`.
- **`CategoryService.listProviderCategories()`** (`CAT-03`). `Category.kind` is unchanged: Delivery stays a service category.
- **Wiring touched outside my folders:** `marketplace.module.ts` (declares `PackageDetailsComponent`, imports `SafeImageComponent`, both mine). No other module, route or shared file changed.

## Re-evaluation pass (10 Dec 2026)

- **One stock rule for my pages:** `core/services/offer-stock.ts` (`saleUnits`, `rentUnits`, `hasUnits`, `stockSummary`). Listing, search, `inStockOnly`, Compare and Details read the two pools, never `isAvailable` / `availableQuantity`.
- **Inventory follows the availability rule:** `unitsReserved(rentals, id, today)`, `peakRentalDemand(rentals, id, from, bufferDays)` and `rentStockError(..., bufferDays)` use `holdWindow` from `core/integration/equipment-calendar.ts`. Rental stock is still never decremented.
- **AI products:** `aiCategoryOf(product)` maps a real product to the engine's category words; the real id stays on the product.
- **Delivery slug:** `DELIVERY_CATEGORY_SLUG = 'delivery'`.
- **Search:** `SearchService.searchAll` also returns published services of approved companies and companies (Tariq's provider) unless a provider of that kind is registered.
- **For Yaqeen:** `freeUnitCodes(...)` in `core/services/unit-codes.ts` returns the codes to offer at hand-over.

## Guest shopping flow
Done directly on `feature/abdallah` with the owners' approval for this flow only: cart, navbar, auth return address, checkout checks. See `GUEST-SHOPPING-FLOW.md`. Product and package details read the guest cart through `CartService.guestItems()`.
