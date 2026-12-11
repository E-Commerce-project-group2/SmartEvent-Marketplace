# Reaching zero "Both" products: the three outstanding dependencies

Owner: Abdallah. This is the forward plan for the 2 products still `offerType: 'both'` after the approved split
([COMPANY-SPLIT-PREVIEW.md](COMPANY-SPLIT-PREVIEW.md)) converted 11 of 13. Nothing below has been applied to live
MockAPI. Two items need Yaqeen; one needs an explicit decision (from whoever owns that business call) once its
own precondition clears.

## A. Product 1, "Banquet Chair" — real, active history on both sides

### What was investigated, and the answer

**Can its offer type change independently of its order/rental history?** Checked directly in Yaqeen's
`rental.service.ts`. The answer is **partially**:

- Every **completed** interaction (orders in any status, and rentals that are `rejected`, `delivered`, `returned`,
  `completed`, `cancelled`) is safe — each keeps its own frozen `productSnapshot` / `nameSnapshot`, which never
  re-reads the live product (`core/services/product-record.ts`'s own comment: "editing a product never rewrites
  an old order"). Changing product 1's offer type would not alter any of these records or their display.
- **One specific future action is not independent**: `RentalService.updateCompanyStatus` only lets the company
  **approve** a still-`pending` rental request when `getRentalProduct()` returns the live product — which requires
  `product.rental !== null` **and** `product.offerType !== 'sale'` **and** `product.status === 'published'`
  (`rental.service.ts:119`, called at `:235` only for the `approved` transition). **Rejecting** a pending request,
  **delivering** an approved one, and **returning** a delivered/overdue one do not call `getRentalProduct()` and
  are unaffected by the product's current offer type.

### What this means concretely

Product 1 has **5 rentals still `pending`** today (ids 11–15, all correctly snapshotted "Banquet Chair," quantities
up to 150 units). If product 1's offer type is changed to `sale` (or `rent`'s object is dropped) while any of
these 5 is still `pending`, the company would permanently lose the ability to **approve** it — only reject would
remain available, denying a real customer request that the data shows was accepted in similar past cases.

### Proposed safe transition (not applied; needs the business call once its precondition is true)

1. **Precondition**: wait until all 5 pending rentals on product 1 reach a terminal-for-this-purpose state —
   `approved` (then the normal delivered/returned path, which stays safe regardless) or `rejected`. This is a
   normal part of the company's existing workflow, not something to force or fast-track.
2. Once zero rentals on product 1 are `pending`, converting its offer type to either single mode is safe: no
   future action on any of its historical or already-approved/delivered/returned rentals depends on the live
   product's current offer type.
3. Which mode to choose then is a business call, not a technical one — product 1 has genuine confirmed sales
   (8 orders) **and** genuine fulfilled/pending rentals (5), so neither "natural fit" argument from
   [COMPANY-SPLIT-PREVIEW.md §2](COMPANY-SPLIT-PREVIEW.md#2-how-the-other-11-both-products-were-assigned) applies
   automatically here. Recommend deciding this alongside Tareq/the company owner once the precondition is met.

## B. Products 5 and 12 — orphaned order/rental references (report for Yaqeen)

Not modified, not reassigned, IDs untouched, exactly as instructed. Documented here for Yaqeen to review and fix
on the `orders`/`rentals` side, since that is his resource.

### Product 5, "Reception Desk" (`id: 5`, `offerType: 'sale'`, `rental: null`)

10 live `rentals` records have `productId: "5"`, but **every one** of their `productSnapshot.name` fields reads
`"Chiavari Gold Chair"`, not "Reception Desk," and their `pricing.unitPricePerDay` is `2` JOD — consistent with a
bulk banquet-chair rental, not a single office-furniture item, and inconsistent with product 5 having no `rental`
object at all today. Rental ids: `1, 2, 3, 4, 5, 6, 7, 8, 9, 10`. Quantities across them total 553 units (10, 30,
40, 20, 60, 90, 150, 50, 89, 14) — again, a chair-rental-scale pattern, not a reception-desk one.

**Likely cause**: `id: 5` used to belong to a different product (something like "Chiavari Gold Chair," itself
plausibly a predecessor or duplicate of product 1, "Banquet Chair") before the `products` collection was reseeded;
the `rentals` test records were never updated or retired when that happened.

**What Yaqeen needs to decide**: whether these 10 rentals should be (a) re-pointed to whichever current product
they actually describe (if one exists), (b) archived/flagged as orphaned test data with no current equivalent, or
(c) left as historical artifacts with a documented caveat. Not something to guess from the `products` side.

### Product 12, "LED Video Wall Panel" (`id: 12`, `offerType: 'both'`)

3 live `orders` records (ids `1`, `2`, `4`) have `items[].productId: "12"`, but their `nameSnapshot` reads
`"Wireless Handheld Microphone"` at `$35`/unit — not LED Video Wall Panel ($780). Same pattern, same likely cause
(a reseed that reused an id a different product used to occupy). Statuses: `delivered`, `completed`, `shipped`;
6 units total.

**What Yaqeen needs to decide**: same three options as product 5, for these 3 orders.

### Why these two are bundled

Same root cause, same resource owner, same kind of fix. Recommend Yaqeen reviews both together rather than one
at a time.

## C. Sequencing to reach zero "Both"

1. **Now**: 11 of 13 converted (done, in the seed file; live data still pending your approval of
   [COMPANY-SPLIT-PREVIEW.md](COMPANY-SPLIT-PREVIEW.md)).
2. **Needs Yaqeen**: resolve products 5 and 12's orphaned references (§B). Once resolved, if product 12 turns out
   to have no real conflicting history after the fix, it converts the same way as the other 11 (see
   [COMPANY-SPLIT-PREVIEW.md §2](COMPANY-SPLIT-PREVIEW.md#2-how-the-other-11-both-products-were-assigned) for the
   "suited to sale or rent" reasoning — LED Video Wall Panel, high-value AV gear, would lean rent by that logic,
   but its real order history, once untangled from the mislabeled rentals, should decide it).
3. **Needs the pending-rental precondition, then a business call**: product 1 (§A) — wait for its 5 pending
   rentals to clear, then decide its single mode.
4. **Needs Tareq**: once 1 and 12 (or whichever of them resolves to a real offer type) are no longer "both,"
   `companies.equipmentActivity` can be set without exception on both companies, and the "both" option can be
   dropped from his registration/profile-edit UI without a legacy case to preserve. Until then, those stay
   backward-compatible (§ below).
5. Only then: the `'both'` branch of `CompanyOfferMode`/legacy-display handling in `products-listing.component.ts`
   (the "Sale + rental" badge) and in `product-record.ts` can be removed outright rather than kept for backward
   compatibility, closing the last acceptance-criteria item ("No Sale + Rental badges anywhere in the UI").

## D. What stays as temporary backward compatibility until then

- `ProductOfferType` keeps `'both'` in its type union (not narrowed) — removing it now would be a breaking type
  change for every other member's file that still reads it, and two live records still use it.
- The "Sale + rental" badge in `products-listing.component.ts` and the "both" branch of `offerType` display
  helpers keep working, so products 1 and 12 are not hidden or shown incorrectly in the meantime.
- `validateDraft()` continues to refuse `'both'` for any **new save** (its own rule, not touched by this), while
  reading an existing `'both'` record is unaffected.
