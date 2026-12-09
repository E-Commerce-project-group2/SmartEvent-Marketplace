# Products and categories MockAPI contract

Abdallah owns the `products` (`PROD-01`) and `categories` (`CAT-01`) resources. Sample data to load: [`sample-data/products.json`](sample-data/products.json) (35 equipment products of company 1) and [`sample-data/categories.json`](sample-data/categories.json) (7 service, 7 product and, as a proposal, 1 delivery category). `products.json` and the first 14 categories are a snapshot of the live resources. The 15th category (Delivery, `CAT-03`) is **not live yet**: it waits for team approval of the shared contract (see [Proposed extension](#proposed-extension-delivery-category-cat-03)). Services and endpoints: `ProductService`, `StockService`, `ProductStatsService`, `SearchService` and `CategoryService` in `core/services/`.

- Products endpoint: `https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/products`
- Categories endpoint: `https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories`

## Products

Every record carries prices, stock and rating twice: as nested contract fields and as flat fields. `ProductService` makes sure the nested ones are always present, and every write goes through `buildRecord()` (Manage Products) or `StockService`, so the two always agree.

| Field | Type and values |
|---|---|
| `id`, `companyId`, `categoryId` | Strings. `companyId` points to `companies`, `categoryId` to a category of kind `product`. |
| `name`, `nameAr`, `slug`, `description`, `descriptionAr` | Text. English name 3 to 80 characters, description 10 to 2000. |
| `images` | `[{ url, alt }]`, at most 8, external `http(s)` links (open decision 13). `avatar` is always empty. |
| `offerType` | `sale`, `rent` or `both`. |
| `sale` / `salePrice` | `{ price, currency: 'JOD' }` or `null` / the same price as a number. |
| `rental` | `{ dailyPrice, weeklyPrice, minDays, maxDays, deposit, deliveryFee, lateFeePerDay, earlyReturnPolicy, terms[] }` or `null`. |
| `dailyRentalPrice`, `weeklyRentalPrice`, `rentalTerms` | Flat copies of the rental prices and the terms joined into one text. |
| `stock` | `{ forSale, forRent }`. **Two separate pools** (open decision 9). |
| `quantity`, `availableQuantity`, `isAvailable` | Flat fields kept in step with `stock`: `quantity = forSale + forRent`; units already taken stay out of `availableQuantity`; `isAvailable = availableQuantity > 0`. |
| `condition`, `conditionNote` | `new`, `like_new`, `good` or `fair`, plus a note. |
| `specs`, `specifications` | `{ brand, material, color, dimensions: { width, depth, height, unit: 'cm' }, weight?: { value, unit: 'kg' } }` and `{ details }` (one readable line). `dimensions` and `weight` describe **one unit** and are the cargo details for delivery (`PROD-11`, see below). |
| `tags`, `location.city`, `rating { avg, count }`, `reviewCount` | Rating values are written only by the review task (`REV-03`). |
| `status`, `isActive`, `archivedAt` | `draft`, `pending`, `published`, `suspended` or `archived`. Only `published` and active products are public. The admin suspends and restores with `ProductService.setStatus`. The company archives with `ProductService.archive` (`status` archived, `isActive` false, `archivedAt` set) and restores with `ProductService.restore` (`status` draft, `isActive` true, `archivedAt` null). `archivedAt` is an ISO 8601 time and is absent on records that were never archived (`PROD-10`). |

### Rules the data follows

- Prices are in JOD, above 0, at most 3 decimals. A weekly price must be lower than 7 days at the daily price. Rental days are whole numbers from `minDays` (at least 1) up to `maxDays` (at most 365). Stock is a whole number from 0 to 10 000 per pool. These limits are checked by `validateDraft()`.
- **Sale stock** is a stored counter. It goes down when the company confirms an order and comes back when a confirmed order is cancelled (open decision 24). "Sold" is calculated from orders and is never stored.
- **Rental stock** is the number of units the company owns for rent. A rental never changes it. Availability on a date is calculated from the rentals on that date: pending, approved and delivered rentals count as reserved, and the end date is not occupied (open decisions 8, 23 and 28).
- Rental stock cannot be lowered below the units that active rentals need at the same time (`StockService.set` and Manage Products refuse it).
- Snapshots: orders and rentals keep the product name and price at the time, so editing a product never rewrites an old record.

### Cargo details (`PROD-11`)

- **Per unit, stored.** `specs.weight` is `{ value, unit: 'kg' }` and `specs.dimensions` is `{ width, depth, height, unit: 'cm' }`. `depth` is the **length** (front to back); the name is kept so nothing existing changes. Units are fixed: kilograms and centimetres. A weight is above 0, at most 5 000 kg, with at most 3 decimals. Each side is 0 (not entered) up to 1 500 cm; either all three sides are entered or none.
- **Optional.** Records saved before this task have no `specs.weight` and some have a size of 0. They still load and save. Nothing is invented for them: all 35 live products have no weight, and one has a size of 0 × 0 × 0.
- **Incomplete means manual.** A product with no weight, or a side that is 0, is *incomplete*. Delivery treats it as needing a **manual assessment**: `cargoFor` returns `null` totals and `needsManualAssessment: true`. Manage Products shows a "No cargo info" flag on those products.
- **Per unit versus shipment.** The product only stores one unit. A shipment's totals are **calculated** from the quantity on the order or rental line (not from the stock): total weight, total volume (the sum of the unit boxes, an upper bound that does not pack or stack), the heaviest piece (the weight of one unit) and the longest side of any single piece. They are never stored on the product.

### Archiving (`PROD-10`)

- **Archive instead of delete.** Archiving keeps the record, its stock and its history. Orders and rentals keep their `productId` and keep working: the company can still confirm, ship, collect and settle them, and `StockService` still moves the stock. Nothing is cancelled. One exception to "carry on": a rental request still **pending** cannot be approved once the product is archived, because `RentalService.updateStatus` (Yaqeen) only accepts published products. Manage Products therefore asks the company to approve or reject pending requests before it archives.
- **Not offered to customers.** Every public page and the cart and rental checks already require `status = published` and an active product, so an archived product is out of search, listings, compare, the item picker, the cart and new rentals.
- **Who can do what.** A company can archive its own draft, pending or published product, and restore its own archived product (as a **draft**, hidden until it publishes it again). A **suspended** product is the administrator's decision: the company can neither archive nor restore it, and `ProductService.archive` and `restore` read the product again before writing, so a suspension made meanwhile is respected. Editing a product never changes a suspended, archived or pending status.
- **Low stock.** An archived product raises no low-stock alert, is not flagged on the Inventory page and is left out of the most-requested list. Its sold history stays in the statistics.
- **Deleting.** Only a **draft** with no orders, rentals (cancelled ones count), reviews or comments can be deleted for good, and the check is repeated right before the delete. If any of those sources cannot be read, the delete is refused. Carts and wishlists belong to each customer and cannot be scanned from here; a cart line whose product is gone is already refused at checkout as unavailable.

### Not decided yet

Open decision 28 (where availability periods such as "available from and to" and blocked periods are stored) is still open, so `products` has no availability field. Availability is calculated from rentals only.

## Categories

| Field | Type and values |
|---|---|
| `id`, `parentId` | Strings. `parentId` is `null` for every category today. |
| `name`, `nameAr`, `slug`, `icon`, `description` | Text. |
| `kind` | `product`, `service`, `venue` or `catering` today; `delivery` is proposed (`CAT-03`). Public product pages use `kind = 'product'` and `isActive = true`. |
| `sortOrder`, `isActive` | Number and boolean. The admin hides a category with `deactivate` and restores it with `activate`; categories are never deleted because products point to them. |

Sara's Manage Categories page uses `CategoryService` (`create`, `update`, `activate`, `deactivate`).

## Proposed extension: Delivery category (`CAT-03`)

**Status: proposal, awaiting team approval of the shared category contract. Nothing has been written to the live `categories` resource.**

The Updated Team Work Packages (revision 02) give a service provider one of **eight** categories. Seven already exist as `kind: 'service'` (ids 1 to 7). The eighth is **Delivery**: contracted delivery and return of equipment orders for suppliers. Delivery is a category, not a fifth role. Roles stay `customer`, `company`, `service_provider` and `admin`.

Category 7, "Transport, Delivery & Setup Services" (`transport-delivery-setup`), stays as it is. It covers transport and installation for events, which the revision keeps separate from delivering contracted orders (its decision 2). Nothing else about the 14 existing rows changes, and their ids stay 1 to 14.

**Contract change that needs approval** (Abdallah owns `categories`; the value set is shared with Tariq, Dana and Sara):

| Where | Change |
|---|---|
| `categories.kind` | A new value `delivery`, next to `product`, `service`, `venue` and `catering`. |
| `core/models/category.model.ts` | `kind: 'product' | 'service' | 'venue' | 'catering' | 'delivery'`. **Not applied** (kept as it was): until Tariq explicitly approves a separate kind, Delivery stays a service category (`kind: 'service'`, slug `delivery-logistics`, Option B). `CategoryService.listProviderCategories()` and `provider-categories.ts` recognise both forms. The row is **not** posted. |
| Sara's Manage Categories page | Its `kinds` list has the four current values. It only needs the new value if the admin should be able to create more delivery categories. Her file is not touched. |

**Exact record to add** (MockAPI assigns `id` and `createdAt`; it is the 15th row in the sample file):

```json
{
  "name": "Delivery & Logistics Services",
  "nameAr": "خدمات التوصيل واللوجستيات",
  "kind": "service",
  "slug": "delivery-logistics",
  "icon": "route",
  "parentId": null,
  "description": "Contracted delivery and return of equipment orders for suppliers. | توصيل وإرجاع طلبات المعدات المتعاقد عليها للموردين.",
  "sortOrder": 8,
  "isActive": true
}
```

**What is ready now** (`core/services/provider-categories.ts`, pure functions, tested, no MockAPI call): `providerCategories(rows)` returns the active service, venue, catering and delivery categories in order (the eight once the row exists), `serviceCategories(rows)` returns the ones a bookable service can use (never Delivery), `deliveryCategory(rows)`, `isDeliveryCategory(row)` and `hasAllProviderCategories(rows)`. They compare `kind` as text, so they work before and after the type change. Once the contract is approved, `CategoryService` gets a one-line `listProviderCategories()` that calls `providerCategories(await this.list())`.

**What other owners do** (their files, not changed here): Tariq stores the chosen category on the company and guards the routes (`AUTH-09` to `AUTH-11`, `COMP-09`, `COMP-10`); Dana keeps services on `serviceCategories` and builds the delivery pages (`DEL-03` to `DEL-10`); Nada shows the eight (`HOME-04`).

## Proposed optional fields on `products` (full-scope pass, 9 Dec 2026)

The code reads and writes these fields, but **no live record has them and no live record is changed by the code until a company saves one**. Every field is optional and additive, so records without them keep working. `products` is the owner's resource; the team is asked to approve the additions (decisions 28 and 29 of [BUSINESS-RULES](BUSINESS-RULES.md)).

| Field | Shape | Task | Rules |
|---|---|---|---|
| `availability` | `{ from: 'YYYY-MM-DD' | null, to: 'YYYY-MM-DD' | null, blocked: [{ from, to, reason }] }` | `PROD-01` (decision 28) | Rentals must start on or after `from`, end on or before `to`, and not cover the nights of a blocked period (a rental may end on the first blocked day). At most 10 blocked periods. Null or missing means no limit. `core/services/availability-periods.ts`. |
| `stockAdjustments` | `[{ at, byUserId, pool: 'sale' | 'rent', from, to, reason, requestId, source: 'count' | 'order' | 'rental' | 'form' }]` | `O19` | Append only; the last 50 lines are kept; a `requestId` already present is ignored, so one adjustment applies once. A count made by the company needs a reason of 3 to 200 characters. `core/services/stock-adjustments.ts`. |
| `tracking` | `{ prefix: 'CH', first: 1, count: 20 }` | `INV-05` | Unit codes are derived (`CH-0001` to `CH-0020`); nothing per unit is stored. `count` may not exceed the units owned. QR text: `SE-<companyId>-<productId>-<code>`. `core/services/unit-codes.ts`. |
| `isPackage`, `package` | `true`, `{ items: [{ productId, quantity }] }` | `PROD-12` (decision 29, option 1) | A package is a record with empty `sale`, `rental` and `stock`: its price and availability are always calculated from the components. `ProductService.list()` hides packages; `listPackages()` returns them. |

Not part of this proposal and not implemented: a package discount, per-unit records, `rentals.unitCodes` (Yaqeen's resource).

## Loading the sample data into an empty project

Create the two resources with the fields above, then POST each object of the two files (without `id`; MockAPI assigns the ids in order). Product records point to category ids 8 to 14, so load the categories first. Skip the 15th category (`delivery-logistics`) until the team has approved the extension above.
