# Review of the 14 concurrently modified files (read-only)

While working this session, 14 files changed on disk that this session did not edit — presumably another active
editor on this same checkout. Per instruction, this review is **read-only**: nothing below was reverted,
overwritten, staged or committed. All 14 remain exactly as their other editor left them, uncommitted.

## The 14 files

| File | What changed |
|---|---|
| `core/services/product-record.ts` | New `activeCategoryIds` param on `validateDraft()` (refuses a category that's no longer active); new `isMoneyAmount()` helper tightening deposit/delivery-fee validation (0–100000, 3 decimals, clearer message); switched from `isImageUrl` to a new `imageLinksError()` helper (adds a duplicate-image check) |
| `core/services/product-search.ts` | New `priceRangeError(min, max)`: refuses negative or reversed min/max price filters |
| `core/services/stock.service.ts` | New `expectedStock` on `StockChangeInfo`; `StockService.set()` now refuses a stale stock count (the product's stock changed since the form read it) |
| `members/abdallah/products/manage/manage-products.component.ts` | Re-checks the category is still active right before saving (re-fetches categories, re-validates) |
| `members/abdallah/products/manage/manage-products.component.html` | Error-count summary banner; `aria-invalid`/`aria-describedby`/`required` on name, description, category fields; AI assistant block is now a collapsible `<details>` |
| `members/abdallah/products/manage/manage-products.component.css` | Styling for the new collapsible block |
| `members/abdallah/products/listing/products-listing.component.ts` | Calls the new `priceRangeError()` before applying filters |
| `members/abdallah/products/listing/products-listing.component.html` | (minor, consistent with the above — display wiring) |
| `members/abdallah/products/listing/products-listing.component.css` | Styling for a new collapsible "optional search" block |
| `members/abdallah/products/details/product-details.component.html` | One new trust-building caption: "Final availability, price, and supplier approval are checked again at checkout." |
| `members/abdallah/inventory/inventory.component.ts` | Passes `expectedStock` into `StockService.set()`; sorts conflicted products to the top of the list |
| `members/abdallah/inventory/inventory.component.html` | New "N needs attention" quick-filter button; the oversold warning is now a `status-error`/`role="alert"` instead of `status-pending`, with an explicit "review orders waiting for confirmation" line |
| `members/abdallah/tests/product-record.spec.ts` | New tests for the active-category check, duplicate images, and JOD fils precision |
| `members/abdallah/tests/search-packages-images.spec.ts` | New test for `priceRangeError` |
| `members/abdallah/tests/stock-service.spec.ts` | New test for the stale-stock-count refusal |

## Overlap and conflict check

**No overlap, no conflict with this session's work.** Every change above is additive and self-contained:

- The offer-type / "Both" removal work from this session (the `companyMode` parameter, the "both" refusal, the
  offer-type template section) is untouched by any of the 14 files — confirmed by re-reading
  `manage-products.component.html` after the concurrent edits: the offer-type `<select>` still has no `"both"`
  option and the `companyMode`-driven lock is still in place.
- The other session's `validateDraft(d, companyMode?, activeCategoryIds?)` signature change kept this session's
  `companyMode` parameter in its original position and only appended a new one — both calls to `validateDraft()`
  in `manage-products.component.ts` were updated by the other session to pass both params correctly.
- `inventory.component.ts`'s new sort/filter work is a genuine, useful response to the exact "sale stock is
  oversold against waiting orders" pattern this session found on products 5 and 12 (see
  `ZERO-BOTH-MIGRATION-PLAN.md`) — it already existed as `conflictsOf()` / `InventoryConflict` with a
  `'sale-over-waiting'` code *before* these 14 changes (confirmed: that function's own definition is not part of
  the diff, only its sort/filter/styling is), so this is the UI surfacing an issue the conflict-detector could
  already flag, not a new mechanism built from scratch.

## Incomplete work

None observed. Every change above compiles together with this session's own changes (confirmed: 321/321 tests
pass, production build succeeds, both re-run after these files last changed) and each new behavior has at least
one accompanying test in the same commit-worthy state.

## Remaining dependencies on Tareq and Yaqeen (consolidated, nothing new since the last report)

| Who | What's needed | Why | Reference |
|---|---|---|---|
| **Tareq** | Set `companies.equipmentActivity` to `'rent'` (Company 1) and `'sale'` (Company 3); update `register.component.ts`'s equipment step and `company-profile-edit.component.ts` to drop "Both" from the company-level choice/display | Those are his owned files (`core/auth/`, `core/data/company.service.ts`, `company-directory.ts`, the registration wizard, the profile-edit page); this session's product-side "Both" removal doesn't touch them | `OFFER-TYPE-MIGRATION.md §4`, `COMPANY-SPLIT-PREVIEW.md §4` |
| **Yaqeen** | Decide what to do with 10 `rentals` (ids 1–10) that reference product 5 but snapshot "Chiavari Gold Chair," and 3 `orders` (ids 1, 2, 4) that reference product 12 but snapshot "Wireless Handheld Microphone" | His resources (`orders`, `rentals`); the fix is a business/data call (re-point, archive, or document), not something to guess from the product side | `ZERO-BOTH-MIGRATION-PLAN.md §B` |
| **Business decision, not file-owner-specific** | Product 1 ("Banquet Chair") stays "Both" until its 5 pending rentals clear (approving one still requires the live product to support rental — verified in `rental.service.ts`), then someone decides its single mode | Real, active history on both sides; no automatic answer | `ZERO-BOTH-MIGRATION-PLAN.md §A` |
