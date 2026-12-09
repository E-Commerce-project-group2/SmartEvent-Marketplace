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

## Search and cart hand-over

- `SearchService.searchProducts(query)` and `filterProducts()` (`core/services/product-search.ts`): text, category, company, price range, offer type, location, condition, rating, in-stock and sort (newest, name, price, rating, popular). `ofApprovedCompanies()` hides products of companies that are not approved.
- Services, venues and catering join Advanced Search through Dana's `SRCH-02`, and companies through Tareq's `SRCH-03`; this folder only provides the product results (`SRCH-01`).
- `toCartProduct(product)` (`products/cart-product.ts`) is the product as Nada's cart needs it.
