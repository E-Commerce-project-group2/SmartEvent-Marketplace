# Offer type: removing "Both" (sale and rental) — findings and migration proposal

Owner of this document: Abdallah (`products`, `PROD-01`, `PROD-06`). Nothing here has been written to the live
`products` or `companies` data; this is a proposal, not a migration that has run.

## 1. The decision

An equipment company now operates in **one mode only**: sale only or rental only. "Both" is no longer a supported
business workflow, for a new company and for a new or edited product. This replaces the current default recorded
in [BUSINESS-RULES.md, open decision 6](BUSINESS-RULES.md#still-open): *"business types describe the company and do
not limit what it can add."* For the equipment sale/rent mode specifically, they now do limit it. The team should
record this as a decided item once approved (it currently reads as still-open and as the opposite rule).

## 2. What changed in Abdallah's own files (already done, not pushed/merged)

- `core/services/product-record.ts`: `validateDraft()` refuses `offerType: 'both'` outright, and additionally
  refuses an offer type that does not match the company's fixed mode (`CompanyOfferMode`, read from
  `companies.equipmentActivity` when it is `'sale'` or `'rent'`).
- `members/abdallah/products/manage/manage-products.component.ts` / `.html` (Add/Edit Product): once the company has
  a fixed mode, the offer-type choice is not shown — the product follows it automatically. "Both" is no longer an
  option in the dropdown for any company.
- Product Details, Marketplace filters, Product Comparison and Inventory Management were **already** built to
  branch on `product.sale` / `product.rental` being present or `null`, not on the `offerType` string, so a sale-only
  or rental-only product already shows only the relevant price, button and stock everywhere. No change was needed
  there. A product saved as `'both'` before this change keeps displaying and editing as it does today (see §4);
  nothing existing was converted.

## 3. Live data today (read-only check, 2026-12-10, no record changed)

| What | Count |
|---|---|
| Total products | 35 |
| Products with `offerType: 'both'` | **13**, all belonging to `companyId: 1` ("Royal Events Equipment") |
| Companies with `equipmentActivity` set to `'sale'` or `'rent'` | 0 |
| Companies with `equipmentActivity` missing entirely (pre-dates the field, includes company 1) | 6 |
| Companies with `equipmentActivity: null` (service providers, correctly not equipment companies) | 9 |

Company 1 owns **all 35** live products (sale-only, rental-only and the 13 "both" ones) and has no
`equipmentActivity` value at all yet — the field pre-dates this row. There is today no company whose
`equipmentActivity` is literally `'both'`; the only concrete thing to resolve is company 1's 13 mixed products.

## 4. Why nothing was converted

Per the task's own rule ("do not arbitrarily convert existing products or modify live MockAPI data") and
`PROD-01`'s existing rule ("editing a product never rewrites an old order"), converting 13 live products
unilaterally would: pick a mode for company 1 without its owner's decision, and could orphan cart lines, rentals
or order snapshots that reference the product's current sale/rental shape. None of that is reversible from here.

## 5. Proposed migration (needs Tareq's and the company owner's sign-off, not run)

1. **Tareq** (owner of `companies`): decide and record `company 1`'s `equipmentActivity`. Since it owns all 35
   products across both pools today, the realistic choices are: (a) split company 1 into two companies (one sale,
   one rental) and reassign `companyId` on the affected products, or (b) pick a single mode for company 1 and
   convert its 13 "both" products to that one mode, leaving their *other* pool's stock at 0 and a note that it is
   no longer offered. Either way, this is a business decision about company 1's real catalog, not a data-shape
   question, so it is Tareq's and the company owner's call, not mine to default.
2. Once a mode is chosen for company 1 (or it is split), I update the 13 records' `offerType`, `sale`/`rental`,
   `salePrice`/`dailyRentalPrice` and the two `stock` pools to match exactly one mode, through `ProductService`
   only (never a raw PUT), preserving `id`, `companyId` (unless split), rating, history and status exactly as they
   are. Orders, rentals and cart lines keep their own snapshots and are not touched (`PROD-01`'s existing rule).
3. **`companies.equipmentActivity`** (Tareq's field): the type should drop `'both'` from its union once no company
   needs it. Until then, `CompanyOfferMode` in `product-record.ts` treats `'both'` the same as "no fixed mode yet"
   (not restricted), so nothing breaks while this is pending.
4. **Registration and company-profile editing** (Tareq's files, not edited here): `features/public/auth/pages/register/register.component.ts`
   (the "equipment" step of the wizard) and `features/company/pages/company-profile-edit/company-profile-edit.component.ts`
   still let a company choose or display `'both'`. These need Tareq's update to drop the "both" option/label once
   the team approves §1, so no *new* company can end up in the state company 1 is in today.

## 6. Other members' files that read `offerType` or `'both'` (not edited here)

Found by a full-repository search; listed so each owner can decide if anything needs a follow-up. None of these
currently break: they either only read `offerType`/`'both'` for a *display* label (safe for the 13 legacy
records) or never receive `'both'` as a value in practice.

| File | Owner | What it does with `offerType` / `'both'` |
|---|---|---|
| `features/customer/events/pages/event-requirements/event-requirements.component.ts` | Marwa (`EVT-07`) | Reads `offerType` to label an item in the requirements list/picker. Display only. |
| `features/customer/rentals/rental.service.ts`, `availability.service.ts`, `pages/rental-order-details/...` | Yaqeen | Read `product.offerType`/`product.rental` to confirm a product is rentable. Already null-safe. |
| `members/nada/cart/cart-catalog.service.ts` | Nada (`CART-02`) | Reads catalog data including `offerType` for cart line display. Display only. |
| `features/public/home/pages/home/home.component.ts` | Nada (`HOME-03`) | Shows `offerType` on home-page product cards. Display only. |
| `core/data/company.service.ts`, `core/data/company-directory.ts`, `core/auth/...` | Tareq | `equipmentActivity`, including the search filter `activity (sale, rent; "both" matches either)`. The search filter is unaffected (it is about *finding* products of either kind, not about a product having both); the registration/profile-edit UI is the part that needs the follow-up in §5.4. |
| `core/services/product-search.ts` (Abdallah's own `SearchService`) | Abdallah | `query.offerType === 'both'` is kept as a guard for the 13 legacy records' searchability; it is never produced by a UI filter today (the listing and search-section filters already only offer `sale`/`rent`/"show all"). No change needed. |

## 7. What is NOT changed by this proposal

- No `products` or `companies` record on the live MockAPI projects was modified.
- Publication status (`draft`/`pending`/`published`/`suspended`/`archived`) and order/rental lifecycle statuses are
  untouched; this proposal only concerns the `offerType` field and its sale/rental side-fields.
- The `ORBIT-Database`-style "don't rewrite history" caution does not apply here (this is live MockAPI data, not
  git), but the same spirit does: nothing irreversible happens until Tareq and company 1's owner decide §5.1.
