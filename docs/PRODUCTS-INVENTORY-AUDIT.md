# Products & Inventory: consolidated audit and prioritized plan

Owner: Abdallah. **Audit only — nothing in this document has been implemented.** No live data touched, nothing
pushed or merged. Four parallel read-only reviews covered Product Details, UI/UX/navigation,
responsive/accessibility, validation, creation/editing, error handling, stock/availability, pricing/rental rules,
and test coverage, across Abdallah's own files only. Before writing this, `PROPOSALS.md` and
`INTEGRATION-MESSAGES.md` (both already in the repo) were re-read in full, because several findings below turned
out to already have a prepared answer waiting on another owner's approval — those are marked **(prepared)** and
should be adopted, not redesigned.

## 0. Already prepared, not yet applied — adopt these first, don't duplicate

| Item | State | Blocked on |
|---|---|---|
| **Image input is a plain URL list, no preview/validation UI** | `ImageUrlFieldComponent` + `SafeImageComponent` already built, standalone, tested, used on Product Details/Compare/packages. A ready patch (`patches/starter-img01-shared-image-components.patch`) wires it into Manage Products | Starter owner applies the patch (moves files to `shared/`, one `CompanyModule` import) |
| **Condition at hand-over is never recorded; two spellings of "condition" meet** | `core/services/condition.ts` (pure, tested) already ships the fix for the spelling problem. A ready patch (`patches/yaqeen-inv05-inv06.patch`) records the baseline condition at delivery, no schema change | Yaqeen applies the patch |
| **Equipment packages** (bundle several products as one listing) | `package-rules.ts` engine fully built and tested (17 tests): validation, pricing, availability, cargo, cart lines — all calculated, nothing stored out of step | Team picks a storage option (recommended: `isPackage`/`package` on `products`, already drafted) |
| **Unit-level QR tracking** | Fully designed (option C: code range on the product, codes handed out per rental), `unit-codes.ts` written and tested | Team approval of the feature itself, a QR library from the Starter owner, Yaqeen's `rentals.unitCodes` field |
| **Overdue rental availability disagrees between Product Details and the checkout** | Exact one-line fix identified and handed to Tareq in `INTEGRATION-MESSAGES.md` (`equipment-calendar.ts`'s `holdWindow`) | Tareq decides whether to apply it |
| **Checkout doesn't check a product's rental availability window/blocked dates** | Exact patch drafted for Yaqeen (`availability.service.ts`, one `periodError` check) in `PROPOSALS.md` | Yaqeen applies it |

None of these need new design work from this audit — they need an owner's decision to apply what already exists.

## 1. New findings from this audit, by severity

### Critical / correctness risk

- **`core/services/offer-stock.ts` (`hasUnits`, `saleUnits`, `rentUnits`, `stockSummary`) has zero test coverage.**
  This is the one function the file's own header comment says every listing/search/compare/details decision must
  go through instead of the flat fields — the single most load-bearing function in the whole "is this available"
  story, untested.
- **`members/abdallah/products/stale-update.ts` (`checkStale`, `staleMessage`) has zero test coverage.** This is
  the concurrent-edit guard `manage-products.component.ts`'s `save()` depends on before every write — if it silently
  stopped detecting a stale edit, two companies could clobber each other's save with no error.
- **Three different "units available" implementations can disagree**, not one: `equipment-calendar.ts`'s
  `heldAvailableQuantity`, `overdue-hold.ts`'s `availableKeepingOverdue` (Product Details/Compare/the date filter),
  and Yaqeen's own `rental-estimate.ts` math (the checkout's approval gate). `overdue-hold.ts`'s own header already
  says this ("the one-line patch... is in PROPOSALS.md") — see §0, this is a known gap, not new, but it's the most
  customer-visible inconsistency in the whole audit (a product can show "available" on its page and be refused at
  approval, or vice versa) and deserves to be first in line once Tareq decides.
- **`manage-products.component.ts`'s outer `save()` catch swallows the real error.** The inner try/catches
  (archive, restore) surface `error.message` specifically; the outer catch wrapping the actual `create()`/`update()`
  call uses a bare generic "could not be saved" message, discarding whatever MockAPI or a business-rule check
  actually said — including a genuine network failure, indistinguishable from a validation problem.

### High

- **Filter state does not survive back-navigation**, except `q`, `category` and `offer` (restored from the URL).
  Price range, availability, condition, rating, location, company and event date are plain component state and
  reset on reload or back-navigation — a customer who filters, opens a product, then goes back starts over.
- **No retry affordance anywhere.** Every failure path (save, archive, restore, stock change) sets an error message
  and stops; the user must manually re-trigger the action. Combined with the swallowed-error issue above, a
  transient network blip looks identical to "you did something wrong."
- **Stale-edit UX is a full replace, not a merge or diff.** When `checkStale` fires, the message says the form
  "will be replaced" — the seller's unsaved edits are discarded outright with no comparison shown.

### Medium

- **Accessibility retrofitting (in progress, concurrently, by another editor) only covers the Add/Edit Product
  form so far** — name, description, category fields have `aria-invalid`/`aria-describedby`; the listing, details,
  compare and inventory pages were not touched and don't have it.
- **No confirmed focus-management in modals** (Add/Edit Product dialog, the inventory stock-count dialog) — no
  focus-trap or return-focus-on-close code was found in either component.
- **Breadcrumb on Product Details skips the category** ("Products / ‹name›", not "Products / ‹Category› / ‹name›").
- **`isMoneyAmount()` (new this session, in `product-record.ts`) isn't reused** by `package-record.ts`, which still
  has its own ad hoc money checks — a small, easy consistency fix once packages are approved anyway.
- **Weekly rental price is never sanity-checked at display time**, only at save — an old record saved before that
  rule existed (or edited directly on MockAPI) would show a nonsensical weekly rate with no flag anywhere in the UI.

### Low / polish

- **"Show more" pagination** is simple and predictable but means repeated clicking through a large catalog; not
  wrong, just worth a second look if the catalog grows much past today's size.
- **Compare table's horizontal scroll at ≤650px has no visible affordance** (scrollbar only) to tell a mobile user
  there's more to see.
- Minor redundant guard in `compare-rental.ts:39` (`!terms && offerType === 'sale'` — the second check is
  logically implied by the first under the current data model, harmless).

## 2. Prioritized implementation plan (not started — awaiting approval)

**Phase 1 — close the two blind spots (low risk, high value, entirely Abdallah's own files, no other owner needed)**
1. Add direct tests for `offer-stock.ts` (`hasUnits`/`saleUnits`/`rentUnits`) and `stale-update.ts`
   (`checkStale`/`staleMessage`) — pure functions, no new code, just coverage for what's already load-bearing.
2. Fix `manage-products.component.ts`'s outer `save()` catch to surface the real error message the same way
   `archive()`/`restore()` already do, instead of a blanket generic message.

**Phase 2 — adopt what's already prepared (§0), none of it is a redesign**
3. Chase the two ready patches (image field, condition-at-hand-over) with their owners — they're reviewed, built
   and tested already.
4. Flag the overdue-availability and checkout-period-check gaps to Tareq/Yaqeen again, since they're the ones who
   can apply the one-line fixes already drafted.

**Phase 3 — UX gaps found in this audit, Abdallah's own files**
5. Persist the remaining filter state (price, availability, condition, rating, location, company, event date) in
   the URL the same way `q`/`category`/`offer` already are.
6. Add a retry affordance to the failure paths that currently just stop (save, archive, restore, stock change).
7. Give the stale-edit dialog a real comparison (what changed) instead of a blind "will be replaced."

**Phase 4 — accessibility and polish, can run alongside the concurrent editor's own a11y work**
8. Extend `aria-invalid`/`aria-describedby` coverage to the listing/details/compare/inventory pages, matching the
   pattern already started in Manage Products.
9. Add focus-trap/return-focus to the Add/Edit Product and stock-count modals.
10. Category level in the Product Details breadcrumb; a display-time sanity note on an implausible weekly price;
    reuse `isMoneyAmount()` in `package-record.ts` once packages are approved; a scroll affordance on the compare
    table.

Nothing above has been implemented. Waiting for your go-ahead on which phase(s) to start, and on the Phase 2
owner decisions, which are not mine to make.
