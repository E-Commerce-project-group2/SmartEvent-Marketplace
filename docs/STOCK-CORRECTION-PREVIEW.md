# Stock correction: read-only preview (not applied to live MockAPI)

Owner: Abdallah (`products`, `PROD-01`, `INV-02`). This document is the preview required before any live write; the
live `products` MockAPI has **not** been changed by anything in this document. The committed seed file
(`docs/sample-data/products.json`) has been updated separately (see §2) — that is a repo file, not live data.

## 1. Why these numbers

30 of 35 live products were seeded with `{forSale: 0, forRent: 0}` (see [OFFER-TYPE-MIGRATION.md](OFFER-TYPE-MIGRATION.md)
and the audit that preceded this document). Quantities below are realistic demo counts by category and offer type:
furniture and decoration (cheap, needed in bulk for an event) get higher counts; screens, stages and photography
gear (pricier, bulkier or more specialised) get lower counts. No product gets stock in a pool its own `offerType`
does not support (a sale-only product's `forRent` stays `0`, and vice versa); a `'both'` product gets both pools,
since this only restocks it, it does not convert its offer type (decision 6 of [OFFER-TYPE-MIGRATION.md](OFFER-TYPE-MIGRATION.md#5-proposed-migration-needs-tareqs-and-the-company-owners-sign-off-not-run)
is untouched).

## 2. The full plan (30 products)

| id | Name | Offer type | Current (sale / rent) | Proposed (sale / rent) | Note |
|---|---|---|---|---|---|
| 3 | Lounge Sofa Set | rent | 0 / 0 | 0 / 12 | — |
| 4 | Round Dining Table | rent | 0 / 0 | 0 / 20 | — |
| 5 | Reception Desk | sale | 0 / 0 | **0 / 0 (unchanged)** | **Excluded**: has confirmed/placed orders for 30 units against 0 stock with no stock-adjustment history — reconcile with Yaqeen first |
| 6 | Professional PA Speaker | both | 0 / 0 | 6 / 10 | — |
| 7 | Wireless Microphone Set | both | 0 / 0 | 10 / 15 | — |
| 8 | Digital Audio Mixer | rent | 0 / 0 | 0 / 8 | — |
| 9 | LED Stage Spotlight | sale | 0 / 0 | 12 / 0 | — |
| 10 | Moving Head Light | rent | 0 / 0 | 0 / 10 | — |
| 11 | 4K Projector | rent | 0 / 0 | 0 / 6 | — |
| 12 | LED Video Wall Panel | both | 0 / 0 | **0 / 0 (unchanged)** | **Excluded**: same reason as product 5 (6 sold units against 0 stock) |
| 13 | Projection Screen | both | 0 / 0 | 5 / 8 | — |
| 14 | Interactive Meeting Display | rent | 0 / 0 | 0 / 4 | — |
| 15 | Presentation Monitor | sale | 0 / 0 | 8 / 0 | — |
| 16 | Modular Stage Platform | rent | 0 / 0 | 0 / 6 | — |
| 17 | Speaker Podium | both | 0 / 0 | 4 / 6 | — |
| 18 | Exhibition Booth | rent | 0 / 0 | 0 / 3 | — |
| 19 | Product Display Stand | sale | 0 / 0 | **0 / 0 (unchanged)** | **Intentional zero**: kept unavailable so the "out of stock" UI state still has a sale-only example |
| 20 | Crowd Control Barrier | both | 0 / 0 | 10 / 20 | — |
| 21 | Wedding Arch | rent | 0 / 0 | 0 / 8 | — |
| 22 | Floral Backdrop | rent | 0 / 0 | **0 / 0 (unchanged)** | **Intentional zero**: kept unavailable so the "out of stock" UI state still has a rental-only example |
| 23 | Table Centerpiece Set | both | 0 / 0 | 20 / 15 | — |
| 24 | Decorative Lighting Set | sale | 0 / 0 | 18 / 0 | — |
| 25 | Graduation Decoration Kit | sale | 0 / 0 | 15 / 0 | — |
| 26 | DSLR Camera Kit | rent | 0 / 0 | 0 / 5 | — |
| 30 | Live Streaming Equipment Kit | both | 0 / 0 | 3 / 5 | — |
| 31 | Outdoor Event Tent | rent | 0 / 0 | 0 / 6 | — |
| 32 | Portable Power Generator | both | 0 / 0 | 4 / 7 | — |
| 33 | Portable Air Conditioner | rent | 0 / 0 | 0 / 8 | — |
| 34 | Extension Cable Kit | sale | 0 / 0 | 25 / 0 | — |
| 35 | Temporary Event Flooring | both | 0 / 0 | **0 / 0 (unchanged)** | **Intentional zero**: kept unavailable so the "out of stock" UI state still has a "both" example |

25 of 30 get a real quantity. 2 (5, 12) are excluded pending Yaqeen. 3 (19, 22, 35) are left at zero on purpose.
Products 1 (Banquet Chair, already has real stock) and 2, 27, 28, 29 (already corrected earlier, see the prior
audit) are untouched by this plan.

## 3. What is NOT in this plan

- Prices, ratings, review counts, `status` (publication), `isActive`, `companyId`, `categoryId`, `offerType`,
  `createdAt` and every order/rental snapshot: untouched.
- Reservations: `peakRentalDemand`/`rentStockError` were checked against the live `rentals` snapshot for every
  rent-capable product in this plan; none of the proposed `forRent` numbers are below what an active rental needs
  (there are none against these 30 products today), so none would be refused by `StockService.assertRentStock`.

## 4. How it would be applied, if approved

Only through `StockService.set(id, forSale, forRent, info)` — never a raw PUT — exactly as the Manage Products
"count the shelves" action does. This keeps the nested `stock` pools and the flat `quantity` / `availableQuantity` /
`isAvailable` mirrors synchronized in the same write, and appends one `stockAdjustments` entry per product with
`source: 'count'`, `reason: 'Demo catalog stock correction (approved <date>)'`, so the change is auditable and
reversible by the same mechanism, the same way any company's own restock would be.

## 5. Seed file (already applied, not live data)

`docs/sample-data/products.json` has been updated with these exact proposed numbers for the 25 non-excluded,
non-intentional-zero products (products 5, 12, 19, 22, 35 are unchanged there too, for the same reasons). This is
a committed repository file and is independent of the live MockAPI project; it only affects a *future* re-seed of
an empty project, never the records already live today.
