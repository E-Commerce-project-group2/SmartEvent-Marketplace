# Products and categories MockAPI contract

Abdallah owns the `products` (`PROD-01`) and `categories` (`CAT-01`) resources. Sample data to load: [`sample-data/products.json`](sample-data/products.json) (35 equipment products of company 1) and [`sample-data/categories.json`](sample-data/categories.json) (7 service and 7 product categories). Both files are a snapshot of the live resources, so loading them into an empty project recreates the same catalog. Services and endpoints: `ProductService`, `StockService`, `ProductStatsService`, `SearchService` and `CategoryService` in `core/services/`.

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
| `specs`, `specifications` | `{ brand, material, color, dimensions: { width, depth, height, unit: 'cm' } }` and `{ details }` (one readable line). |
| `tags`, `location.city`, `rating { avg, count }`, `reviewCount` | Rating values are written only by the review task (`REV-03`). |
| `status`, `isActive` | `draft`, `pending`, `published`, `suspended` or `archived`. Only `published` and active products are public. The admin suspends and restores with `ProductService.setStatus`. |

### Rules the data follows

- Prices are in JOD, above 0, at most 3 decimals. A weekly price must be lower than 7 days at the daily price. Rental days are whole numbers from `minDays` (at least 1) up to `maxDays` (at most 365). Stock is a whole number from 0 to 10 000 per pool. These limits are checked by `validateDraft()`.
- **Sale stock** is a stored counter. It goes down when the company confirms an order and comes back when a confirmed order is cancelled (open decision 24). "Sold" is calculated from orders and is never stored.
- **Rental stock** is the number of units the company owns for rent. A rental never changes it. Availability on a date is calculated from the rentals on that date: pending, approved and delivered rentals count as reserved, and the end date is not occupied (open decisions 8, 23 and 28).
- Rental stock cannot be lowered below the units that active rentals need at the same time (`StockService.set` and Manage Products refuse it).
- Snapshots: orders and rentals keep the product name and price at the time, so editing a product never rewrites an old record.

### Not decided yet

Open decision 28 (where availability periods such as "available from and to" and blocked periods are stored) is still open, so `products` has no availability field. Availability is calculated from rentals only.

## Categories

| Field | Type and values |
|---|---|
| `id`, `parentId` | Strings. `parentId` is `null` for every category today. |
| `name`, `nameAr`, `slug`, `icon`, `description` | Text. |
| `kind` | `product`, `service`, `venue` or `catering`. Public product pages use `kind = 'product'` and `isActive = true`. |
| `sortOrder`, `isActive` | Number and boolean. The admin hides a category with `deactivate` and restores it with `activate`; categories are never deleted because products point to them. |

Sara's Manage Categories page uses `CategoryService` (`create`, `update`, `activate`, `deactivate`).

## Loading the sample data into an empty project

Create the two resources with the fields above, then POST each object of the two files (without `id`; MockAPI assigns the ids in order). Product records point to category ids 8 to 14, so load the categories first.
