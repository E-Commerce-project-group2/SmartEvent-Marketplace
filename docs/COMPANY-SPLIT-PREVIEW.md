# Strict single-mode company split: complete preview (not applied)

Owner of this document: Abdallah (`products`, `PROD-01`, `INV-02`). **Nothing on live MockAPI has been changed.**
This supersedes the distribution questions in [OFFER-TYPE-MIGRATION.md](OFFER-TYPE-MIGRATION.md) and replaces the
stock-only plan in [STOCK-CORRECTION-PREVIEW.md](STOCK-CORRECTION-PREVIEW.md) with one that also splits the company
and converts the "Both" products, per the confirmed direction: Company 1 (Royal Events Equipment) → Rental only;
Company 3 (Prime Sound & Light) → Sale only, keeping its existing "services" business type.

## 1. A new finding first: two "Both" products cannot be converted yet — they have a data bug, not just missing stock

A full dependency check (orders, rentals, stock-adjustment history, comments) across all 35 products surfaced this,
not assumed:

- **Product 1, "Banquet Chair"**: 8 orders and 5 pending rentals, **all correctly** snapshotted as "Banquet Chair."
  This is genuine, active, dual-sided history — it is really being both sold and rented. Converting it to either
  single mode would discard real history on the other side. **Excluded from this plan; needs an explicit decision,
  not an automatic one.**
- **Product 5, "Reception Desk"** (not itself a "Both" product, but relevant to the same investigation): its 10
  "rental" records all snapshot a **different product**, `"Chiavari Gold Chair"`, at a different price (2 JOD/day,
  not Reception Desk's real profile — a sale-only item with no rental price at all). This is a pre-existing data
  bug — a left-over reference from before the products collection was reseeded, not something this session or
  the stock correction caused. **Needs Yaqeen**, who owns `rentals`, to confirm what the right fix is (point the
  records at the real product those 10 rentals were for, or archive them).
- **Product 12, "LED Video Wall Panel"**: the same bug. Its 3 orders snapshot `"Wireless Handheld Microphone"` at
  $35/unit, not LED Video Wall Panel ($780). **Needs Yaqeen**, same as product 5.

Both product 5 and 12's issue is the same root cause (orphaned order/rental references surviving a product
reseed) and should likely be fixed together, once Yaqeen confirms the real products those records belong to.

**Consequence for the acceptance criteria:** this plan converts **11 of the 13** "Both" products. Reaching
"zero products with offerType: both" needs two more decisions first: what to do with product 1 (a real dual-use
product), and Yaqeen's fix for product 12 (which stays "Both" until then; product 5 was never "Both").

## 2. How the other 11 "Both" products were assigned

No stored metric separates "suited to sale" from "suited to rental" — equipment categories and prices were
matched against which model event-equipment businesses normally use for that kind of item (bulky/specialised
production gear is normally rented per event; small, cheap accessories are normally owned). This is a judgement
call, not a measurement, and the two closest calls are marked:

| id | Name | → | Why |
|---|---|---|---|
| 2 | Conference Table | Rent | Already has 0 sale stock, real rent stock (12); event tables are normally rented, not bought |
| 6 | Professional PA Speaker | Rent | Event sound gear is normally rented per event |
| 7 | Wireless Microphone Set | Rent | Same as above |
| 13 | Projection Screen | Rent | Event AV, normally rented |
| 17 | Speaker Podium | Rent | **Closest call** — podiums are sometimes owned by a venue, but stage equipment here leans rental |
| 20 | Crowd Control Barrier | Rent | Temporary, one-event use; classic rental item |
| 23 | Table Centerpiece Set | Rent | **Closest call** — event decor companies typically rent elaborate sets rather than buying them once |
| 28 | Camera Tripod | **Sale** | Cheap personal/professional accessory; already has real stock on both pools (5/5) from a prior correction |
| 30 | Live Streaming Equipment Kit | Rent | High-value production gear, normally rented per event |
| 32 | Portable Power Generator | Rent | Heavy equipment, classic event rental |
| 35 | Temporary Event Flooring | Rent | "Temporary" is literally the point — used once, returned |

This produces a lopsided 10-rent-vs-1-sale split of the 11, on top of the 15-vs-7 split the catalog already had.
Company 3 ends up with 7 products (the 6 moved sale-only ones + Camera Tripod), Company 1 keeps 28 (15 rent-only +
10 converted + the 3 excluded, which stay put either way). **If you want a more even catalog for testing, 17 and
23 are the two to reconsider** — nothing below depends on exactly where they land.

## 3. The complete before/after table (all 35 products)

| id | Name | Company (now→proposed) | Offer (now→proposed) | Sale price | Daily rent | Stock now (sale/rent) | Stock proposed (sale/rent) | Dependencies |
|---|---|---|---|---|---|---|---|---|
| 1 | Banquet Chair | 1 → 1 | both → **unchanged** | 32 | 2.5 | 7/25 | unchanged | **EXCLUDED** — 8 orders, 5 pending rentals |
| 2 | Conference Table | 1 → 1 | both → rent | 145 | 11 | 0/12 | 0/12 | none |
| 3 | Lounge Sofa Set | 1 → 1 | rent → rent | — | — | 0/0 | 0/12 | none |
| 4 | Round Dining Table | 1 → 1 | rent → rent | — | — | 0/0 | 0/20 | none |
| 5 | Reception Desk | 1 → 1 | sale → **unchanged** | 220 | — | 0/0 | unchanged | **EXCLUDED** — orphaned rental refs (bug) |
| 6 | Professional PA Speaker | 1 → 1 | both → rent | 390 | 28 | 0/0 | 0/10 | none |
| 7 | Wireless Microphone Set | 1 → 1 | both → rent | 185 | 16 | 0/0 | 0/15 | none |
| 8 | Digital Audio Mixer | 1 → 1 | rent → rent | — | — | 0/0 | 0/8 | none |
| 9 | LED Stage Spotlight | 1 → **3** | sale → sale | — | — | 0/0 | 12/0 | none |
| 10 | Moving Head Light | 1 → 1 | rent → rent | — | — | 0/0 | 0/10 | none |
| 11 | 4K Projector | 1 → 1 | rent → rent | — | — | 0/0 | 0/6 | none |
| 12 | LED Video Wall Panel | 1 → 1 | both → **unchanged** | 780 | 42 | 0/0 | unchanged | **EXCLUDED** — orphaned order refs (bug) |
| 13 | Projection Screen | 1 → 1 | both → rent | 125 | 10 | 0/0 | 0/8 | none |
| 14 | Interactive Meeting Display | 1 → 1 | rent → rent | — | — | 0/0 | 0/4 | none |
| 15 | Presentation Monitor | 1 → **3** | sale → sale | — | — | 0/0 | 8/0 | none |
| 16 | Modular Stage Platform | 1 → 1 | rent → rent | — | — | 0/0 | 0/6 | none |
| 17 | Speaker Podium | 1 → 1 | both → rent | 240 | 18 | 0/0 | 0/6 | none |
| 18 | Exhibition Booth | 1 → 1 | rent → rent | — | — | 0/0 | 0/3 | none |
| 19 | Product Display Stand | 1 → **3** | sale → sale | — | — | 0/0 | **0/0 (intentional zero)** | none |
| 20 | Crowd Control Barrier | 1 → 1 | both → rent | 72 | 5 | 0/0 | 0/20 | none |
| 21 | Wedding Arch | 1 → 1 | rent → rent | — | — | 0/0 | 0/8 | none |
| 22 | Floral Backdrop | 1 → 1 | rent → rent | — | — | 0/0 | **0/0 (intentional zero)** | none |
| 23 | Table Centerpiece Set | 1 → 1 | both → rent | 160 | 22 | 0/0 | 0/15 | none |
| 24 | Decorative Lighting Set | 1 → **3** | sale → sale | — | — | 0/0 | 18/0 | none |
| 25 | Graduation Decoration Kit | 1 → **3** | sale → sale | — | — | 0/0 | 15/0 | none |
| 26 | DSLR Camera Kit | 1 → 1 | rent → rent | — | — | 0/0 | 0/5 | none |
| 27 | Professional Video Camera | 1 → 1 | rent → rent | — | — | 0/5 | 0/5 | none |
| 28 | Camera Tripod | 1 → **3** | both → **sale** | 58 | 6 | 5/5 | 5/0 | none |
| 29 | Photo Booth | 1 → 1 | rent → rent | — | — | 0/5 | 0/5 | none |
| 30 | Live Streaming Equipment Kit | 1 → 1 | both → rent | 920 | 75 | 0/0 | 0/5 | none |
| 31 | Outdoor Event Tent | 1 → 1 | rent → rent | — | — | 0/0 | 0/6 | none |
| 32 | Portable Power Generator | 1 → 1 | both → rent | 720 | 45 | 0/0 | 0/7 | none |
| 33 | Portable Air Conditioner | 1 → 1 | rent → rent | — | — | 0/0 | 0/8 | none |
| 34 | Extension Cable Kit | 1 → **3** | sale → sale | — | — | 0/0 | 25/0 | none |
| 35 | Temporary Event Flooring | 1 → 1 | both → rent | 34 | 4 | 0/0 | **0/0 (intentional zero)** | none |

Prices, ratings, review counts, `status` (publication), `isActive` and every order/rental snapshot are untouched
for all 35 — this table only changes `companyId`, `offerType`, `sale`/`rental` (dropping the unsupported side) and
`stock`. Products 1, 5 and 12 are listed as "unchanged" because this plan does not touch them at all.

## 4. What this needs from Tareq (not done here, his file)

Setting `companies.equipmentActivity`:
- Company 1 (Royal Events Equipment): `'rent'`
- Company 3 (Prime Sound & Light): `'sale'`. Its `businessTypes` stays `["equipment", "services"]` — its services
  activity is not touched by this.

This is the only write this plan needs on the `companies` resource. Everything else (the 35 products' `companyId`
and `offerType`) is a write to **Abdallah's own** `products` resource and needs no change to any `companies` record.

## 5. Verified, not assumed

- **Reservations**: checked every rent-capable product in this plan against the live `rentals` snapshot — none
  has an active rental that the proposed `forRent` would fall short of (because none of the 11 converting products
  has any rental history at all; see §1 for the one exception, product 1, which is excluded).
- **Reviews/comments**: checked the live `comments` resource (4 records) — none reference any product moving to
  Company 3 or converting offer type. The only two products any comment references are 1 and 5, both already
  excluded for other reasons.
- **Order/rental dependents**: the full check covered all 35 products, not just the 13 "Both" ones; the only three
  with any order, rental, stock-adjustment or comment history are 1, 5 and 12 — the three already excluded.

## 6. How it would be applied, if approved

- `companyId` and `offerType` changes: through `ProductService.update()` (now with the nested-object safety fix),
  one product at a time, same as `buildRecord()` would send for a normal edit — not a raw partial PUT.
- Stock changes: through `StockService.set()` only, exactly as in the prior stock-correction plan, keeping the
  nested pools and the flat mirror fields (`quantity`, `availableQuantity`, `isAvailable`) in sync in the same write.
- `companies.equipmentActivity`: not applied by this plan at all — Tareq's action, listed in §4.

## 7. Workflow testability after this split

- **Purchase flow**: Company 3 has 7 products to test against (6 moved sale-only + Camera Tripod).
- **Rental flow**: Company 1 has 28 products to test against (15 existing rent-only + 10 converted + the 3
  excluded, which keep working exactly as they do today).
- Both remain fully exercisable; neither flow loses its only example.
